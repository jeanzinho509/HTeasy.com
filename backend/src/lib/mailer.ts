import nodemailer from 'nodemailer';
import { prisma } from './prisma';
import { withSystemRlsContext } from './rls';
import { AppError } from './appError';
import {
  escapeHtml,
  maskEmail,
  neutralizeUserLinks,
  neutralizeUserLinksPlainText,
  sanitizeTrustedActionUrl,
  stripEmDashes,
} from './emailSanitizer';
import { redactForLog } from './logRedactor';

export type EmailCategory =
  | 'TRANSACTIONAL_CRITICAL'
  | 'TRANSACTIONAL'
  | 'MARKETING';

export type MailProviderName = 'brevo' | 'smtp';

interface SendPasswordResetEmailParams {
  to: string;
  userName: string;
  resetUrl: string;
}

interface SendVerificationCodeEmailParams {
  to: string;
  userName: string;
  code: string;
}

export interface SendNotificationEmailParams {
  to: string;
  userName: string;
  subject: string;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  category?: EmailCategory;
  unsubscribeUrl?: string;
}

interface RawEmailPayload {
  to: string;
  toName?: string;
  subject: string;
  text: string;
  html: string;
  category: EmailCategory;
  headers?: Record<string, string>;
}

export interface EmailDailyUsageSnapshot {
  dateKey: string;
  dailyLimit: number;
  warnPercent: number;
  marketingReservePercent: number;
  totalSent: number;
  criticalSent: number;
  transactionalSent: number;
  marketingSent: number;
  marketingBlocked: number;
  fallbackUsed: number;
  usagePercent: number;
  marketingPaused: boolean;
  primaryProvider: MailProviderName | 'none';
  fallbackConfigured: boolean;
}

interface MemoryQuotaRecord {
  dateKey: string;
  totalSent: number;
  criticalSent: number;
  transactionalSent: number;
  marketingSent: number;
  marketingBlocked: number;
  fallbackUsed: number;
  warnLogged: boolean;
}

const EXTERNAL_EMAIL_TIMEOUT_MS = 10_000;

let memoryQuota: MemoryQuotaRecord = createEmptyQuota(getUtcDateKey());

function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function createEmptyQuota(dateKey: string): MemoryQuotaRecord {
  return {
    dateKey,
    totalSent: 0,
    criticalSent: 0,
    transactionalSent: 0,
    marketingSent: 0,
    marketingBlocked: 0,
    fallbackUsed: 0,
    warnLogged: false,
  };
}

function parsePositiveIntEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.floor(raw);
  }
  return fallback;
}

function getQuotaConfig() {
  return {
    dailyLimit: parsePositiveIntEnv('EMAIL_DAILY_LIMIT', 300),
    warnPercent: Math.min(
      100,
      parsePositiveIntEnv('EMAIL_DAILY_WARN_PERCENT', 80)
    ),
    marketingReservePercent: Math.min(
      100,
      parsePositiveIntEnv('EMAIL_MARKETING_RESERVE_PERCENT', 85)
    ),
  };
}

export function resetEmailQuotaStateForTests(): void {
  memoryQuota = createEmptyQuota(getUtcDateKey());
}

export function setEmailQuotaCountForTests(partial: {
  totalSent?: number;
  criticalSent?: number;
  transactionalSent?: number;
  marketingSent?: number;
  marketingBlocked?: number;
  fallbackUsed?: number;
}): void {
  const today = getUtcDateKey();
  if (memoryQuota.dateKey !== today) {
    memoryQuota = createEmptyQuota(today);
  }
  memoryQuota = {
    ...memoryQuota,
    ...partial,
  };
}

function isBrevoConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY?.trim());
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function isMailProviderConfigured(): boolean {
  return isBrevoConfigured() || isSmtpConfigured();
}

function getPrimaryProviderName(): MailProviderName | 'none' {
  if (isBrevoConfigured()) return 'brevo';
  if (isSmtpConfigured()) return 'smtp';
  return 'none';
}

function parseSender(fromHeader: string): { name: string; email: string } {
  const match = fromHeader.match(/^(.*)<([^>]+)>$/);
  if (match) {
    const name = match[1].trim().replace(/^["']|["']$/g, '');
    const email = match[2].trim();
    return { name: name || 'HTEasy Marketplace', email };
  }
  return { name: 'HTEasy Marketplace', email: fromHeader.trim() };
}

async function syncQuotaFromDbIfAvailable(
  dateKey: string
): Promise<MemoryQuotaRecord> {
  if (memoryQuota.dateKey !== dateKey) {
    memoryQuota = createEmptyQuota(dateKey);
  }

  // Em testes sem banco real ou quando o contador em memória já foi populado, não deixa falha de DB travar o envio
  try {
    if (typeof prisma?.$transaction === 'function') {
      const dbRow = await withSystemRlsContext((tx) =>
        tx.emailDailyUsage.findUnique({
          where: { dateKey },
        })
      );
      if (dbRow) {
        memoryQuota.totalSent = Math.max(memoryQuota.totalSent, dbRow.totalSent);
        memoryQuota.criticalSent = Math.max(
          memoryQuota.criticalSent,
          dbRow.criticalSent
        );
        memoryQuota.transactionalSent = Math.max(
          memoryQuota.transactionalSent,
          dbRow.transactionalSent
        );
        memoryQuota.marketingSent = Math.max(
          memoryQuota.marketingSent,
          dbRow.marketingSent
        );
        memoryQuota.marketingBlocked = Math.max(
          memoryQuota.marketingBlocked,
          dbRow.marketingBlocked
        );
        memoryQuota.fallbackUsed = Math.max(
          memoryQuota.fallbackUsed,
          dbRow.fallbackUsed
        );
        if (dbRow.warnLoggedAt) {
          memoryQuota.warnLogged = true;
        }
      }
    }
  } catch {
    // Fallback em memória garantido
  }

  return memoryQuota;
}

async function persistQuotaIncrement(params: {
  dateKey: string;
  category?: EmailCategory;
  marketingBlocked?: boolean;
  usedFallback?: boolean;
  markWarnLogged?: boolean;
}): Promise<void> {
  const { dateKey, category, marketingBlocked, usedFallback, markWarnLogged } =
    params;

  if (memoryQuota.dateKey !== dateKey) {
    memoryQuota = createEmptyQuota(dateKey);
  }

  if (marketingBlocked) {
    memoryQuota.marketingBlocked += 1;
  } else if (category) {
    memoryQuota.totalSent += 1;
    if (category === 'TRANSACTIONAL_CRITICAL') memoryQuota.criticalSent += 1;
    if (category === 'TRANSACTIONAL') memoryQuota.transactionalSent += 1;
    if (category === 'MARKETING') memoryQuota.marketingSent += 1;
  }

  if (usedFallback) {
    memoryQuota.fallbackUsed += 1;
  }

  if (markWarnLogged) {
    memoryQuota.warnLogged = true;
  }

  try {
    if (prisma?.emailDailyUsage?.upsert) {
      await prisma.emailDailyUsage.upsert({
        where: { dateKey },
        create: {
          dateKey,
          totalSent: marketingBlocked ? 0 : category ? 1 : 0,
          criticalSent: category === 'TRANSACTIONAL_CRITICAL' ? 1 : 0,
          transactionalSent: category === 'TRANSACTIONAL' ? 1 : 0,
          marketingSent: !marketingBlocked && category === 'MARKETING' ? 1 : 0,
          marketingBlocked: marketingBlocked ? 1 : 0,
          fallbackUsed: usedFallback ? 1 : 0,
          warnLoggedAt: markWarnLogged ? new Date() : null,
        },
        update: {
          ...(marketingBlocked
            ? { marketingBlocked: { increment: 1 } }
            : category
              ? {
                  totalSent: { increment: 1 },
                  ...(category === 'TRANSACTIONAL_CRITICAL'
                    ? { criticalSent: { increment: 1 } }
                    : {}),
                  ...(category === 'TRANSACTIONAL'
                    ? { transactionalSent: { increment: 1 } }
                    : {}),
                  ...(category === 'MARKETING'
                    ? { marketingSent: { increment: 1 } }
                    : {}),
                }
              : {}),
          ...(usedFallback ? { fallbackUsed: { increment: 1 } } : {}),
          ...(markWarnLogged ? { warnLoggedAt: new Date() } : {}),
        },
      });
    }
  } catch {
    // Nunca derruba envio se a persistência do contador falhar
  }
}

export async function getEmailDailyUsageSummary(): Promise<EmailDailyUsageSnapshot> {
  const dateKey = getUtcDateKey();
  const state = await syncQuotaFromDbIfAvailable(dateKey);
  const { dailyLimit, warnPercent, marketingReservePercent } = getQuotaConfig();
  const usagePercent = Math.round((state.totalSent / dailyLimit) * 10000) / 100;
  const marketingPaused = usagePercent >= marketingReservePercent;

  return {
    dateKey,
    dailyLimit,
    warnPercent,
    marketingReservePercent,
    totalSent: state.totalSent,
    criticalSent: state.criticalSent,
    transactionalSent: state.transactionalSent,
    marketingSent: state.marketingSent,
    marketingBlocked: state.marketingBlocked,
    fallbackUsed: state.fallbackUsed,
    usagePercent,
    marketingPaused,
    primaryProvider: getPrimaryProviderName(),
    fallbackConfigured: isBrevoConfigured() && isSmtpConfigured(),
  };
}

class MailProviderError extends Error {
  public readonly retryable: boolean;
  public readonly statusCode?: number;

  constructor(message: string, retryable: boolean, statusCode?: number) {
    super(message);
    this.name = 'MailProviderError';
    this.retryable = retryable;
    this.statusCode = statusCode;
  }
}

async function sendViaBrevo(
  from: string,
  payload: RawEmailPayload
): Promise<void> {
  const sender = parseSender(from);
  let response: Response;

  try {
    response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(EXTERNAL_EMAIL_TIMEOUT_MS),
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': process.env.BREVO_API_KEY!.trim(),
      },
      body: JSON.stringify({
        sender,
        to: [
          {
            email: payload.to,
            ...(payload.toName ? { name: payload.toName } : {}),
          },
        ],
        subject: payload.subject,
        textContent: payload.text,
        htmlContent: payload.html,
        ...(payload.headers && Object.keys(payload.headers).length > 0
          ? { headers: payload.headers }
          : {}),
      }),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Brevo network/timeout error';
    throw new MailProviderError(message, true);
  }

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    const retryable = response.status === 429 || response.status >= 500;
    throw new MailProviderError(
      `Brevo API error (${response.status}): ${errorText.slice(0, 200)}`,
      retryable,
      response.status
    );
  }
}

async function sendViaSmtp(
  from: string,
  payload: RawEmailPayload
): Promise<void> {
  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port,
    secure: port === 465,
    connectionTimeout: EXTERNAL_EMAIL_TIMEOUT_MS,
    greetingTimeout: EXTERNAL_EMAIL_TIMEOUT_MS,
    socketTimeout: EXTERNAL_EMAIL_TIMEOUT_MS,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
  });

  await transporter.sendMail({
    from,
    to: payload.to,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
    ...(payload.headers && Object.keys(payload.headers).length > 0
      ? { headers: payload.headers }
      : {}),
  });
}

async function deliverEmail(payload: RawEmailPayload): Promise<{
  delivered: boolean;
  blockedByQuota?: boolean;
  provider?: MailProviderName;
  usedFallback?: boolean;
}> {
  const dateKey = getUtcDateKey();
  const state = await syncQuotaFromDbIfAvailable(dateKey);
  const { dailyLimit, warnPercent, marketingReservePercent } = getQuotaConfig();
  const currentUsagePercent = (state.totalSent / dailyLimit) * 100;

  if (
    payload.category === 'MARKETING' &&
    currentUsagePercent >= marketingReservePercent
  ) {
    await persistQuotaIncrement({ dateKey, marketingBlocked: true });
    console.warn('[HTEasy Mailer] Marketing email paused to reserve quota', {
      dateKey,
      totalSent: state.totalSent,
      dailyLimit,
      marketingReservePercent,
      to: maskEmail(payload.to),
    });
    return { delivered: false, blockedByQuota: true };
  }

  const shouldWarn =
    !state.warnLogged &&
    ((state.totalSent + 1) / dailyLimit) * 100 >= warnPercent;
  if (shouldWarn) {
    console.warn('[HTEasy Mailer] Daily email quota threshold reached', {
      dateKey,
      totalSent: state.totalSent + 1,
      dailyLimit,
      warnPercent,
    });
  }

  if (!isMailProviderConfigured()) {
    console.info(
      `[HTEasy Mailer] Delivery skipped (no provider) type=${payload.category} to=${maskEmail(payload.to)}`
    );
    return { delivered: false };
  }

  const from =
    process.env.EMAIL_FROM || 'HTEasy Marketplace <no-reply@hteasy.com>';

  if (isBrevoConfigured()) {
    try {
      await sendViaBrevo(from, payload);
      await persistQuotaIncrement({
        dateKey,
        category: payload.category,
        markWarnLogged: shouldWarn,
      });
      return { delivered: true, provider: 'brevo', usedFallback: false };
    } catch (primaryErr) {
      const canFallback =
        isSmtpConfigured() &&
        (!(primaryErr instanceof MailProviderError) || primaryErr.retryable);

      if (!canFallback) {
        throw primaryErr;
      }

      console.warn(
        '[HTEasy Mailer] Primary provider (brevo) failed; attempting Plan B (smtp)',
        {
          category: payload.category,
          to: maskEmail(payload.to),
          error: redactForLog(primaryErr),
        }
      );

      await sendViaSmtp(from, payload);
      await persistQuotaIncrement({
        dateKey,
        category: payload.category,
        usedFallback: true,
        markWarnLogged: shouldWarn,
      });
      return { delivered: true, provider: 'smtp', usedFallback: true };
    }
  }

  await sendViaSmtp(from, payload);
  await persistQuotaIncrement({
    dateKey,
    category: payload.category,
    markWarnLogged: shouldWarn,
  });
  return { delivered: true, provider: 'smtp', usedFallback: false };
}

export async function sendPasswordResetEmail({
  to,
  userName,
  resetUrl,
}: SendPasswordResetEmailParams): Promise<{
  delivered: boolean;
  previewUrl?: string;
  provider?: MailProviderName;
  usedFallback?: boolean;
}> {
  const safeResetUrl = sanitizeTrustedActionUrl(resetUrl);
  if (!safeResetUrl) {
    throw new AppError(
      'UNTRUSTED_EMAIL_URL',
      'Lyen reyinisyalizasyon an pa otorize.',
      400
    );
  }

  const safeNamePlain = neutralizeUserLinksPlainText(userName);
  const safeNameHtml = neutralizeUserLinks(userName);
  const safeUrlAttr = escapeHtml(safeResetUrl);
  const subject = stripEmDashes(
    'HTEasy | Reyinisyalize modpas ou / Redefinir senha'
  );

  const text = [
    `Bonjou ${safeNamePlain},`,
    '',
    'Nou resevwa yon demann pou chanje modpas kont HTEasy ou a.',
    `Klike sou lyen sa a (valid pandan 30 minit, itilizasyon inik): ${safeResetUrl}`,
    '',
    'Si se pa ou ki fè demann sa a, inyore imèl sa a.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
      <h2 style="color: #0051c3; margin-bottom: 12px;">HTEasy Marketplace</h2>
      <p>Bonjou <strong>${safeNameHtml}</strong>,</p>
      <p>Nou resevwa yon demann pou reyinisyalize modpas kont ou a.</p>
      <p style="margin: 24px 0;">
        <a href="${safeUrlAttr}" style="display: inline-block; background: #0051c3; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 8px;">
          Chanje modpas mwen
        </a>
      </p>
      <p style="font-size: 13px; color: #6b7280;">
        Lyen sa a ap ekspire nan <strong>30 minit</strong> epi li valid pou yon sèl itilizasyon. Si bouton an pa mache, kopye adrès sa a nan navigatè ou:<br/>
        <a href="${safeUrlAttr}" style="color: #0051c3;">${safeUrlAttr}</a>
      </p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="font-size: 12px; color: #9ca3af;">
        Si se pa ou ki fè demann sa a, ou ka inyore mesaj sa a an sekirite.
      </p>
    </div>
  `;

  const result = await deliverEmail({
    to,
    toName: safeNamePlain,
    subject,
    text,
    html,
    category: 'TRANSACTIONAL_CRITICAL',
  });

  if (!result.delivered && process.env.NODE_ENV !== 'production') {
    return { delivered: false, previewUrl: safeResetUrl };
  }

  return {
    delivered: result.delivered,
    provider: result.provider,
    usedFallback: result.usedFallback,
  };
}

export async function sendEmailVerificationCode({
  to,
  userName,
  code,
}: SendVerificationCodeEmailParams): Promise<{
  delivered: boolean;
  previewCode?: string;
  provider?: MailProviderName;
  usedFallback?: boolean;
}> {
  const safeNamePlain = neutralizeUserLinksPlainText(userName);
  const safeNameHtml = neutralizeUserLinks(userName);
  const safeCode = escapeHtml(code.trim());
  const subject = stripEmDashes('HTEasy | Kòd verifikasyon kont ou a');

  const text = [
    `Bonjou ${safeNamePlain},`,
    '',
    'Mèsi paske ou kreye yon kont sou HTEasy Marketplace.',
    `Kòd verifikasyon ou a se: ${code.trim()}`,
    '',
    'Kòd sa a valid pandan 15 minit. Si se pa ou ki kreye kont sa a, inyore imèl sa a.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
      <h2 style="color: #0051c3; margin-bottom: 12px;">HTEasy Marketplace</h2>
      <p>Bonjou <strong>${safeNameHtml}</strong>,</p>
      <p>Mèsi paske ou enskri sou HTEasy. Antre kòd 6 chif sa a pou konfime adrès imèl ou:</p>
      <div style="margin: 24px 0; padding: 16px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; text-align: center;">
        <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0051c3;">${safeCode}</span>
      </div>
      <p style="font-size: 13px; color: #6b7280;">
        Kòd sa a ap ekspire nan <strong>15 minit</strong>. Pa pataje kòd sa a ak pèsonn.
      </p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="font-size: 12px; color: #9ca3af;">
        Si se pa ou ki kreye kont sa a, ou ka inyore mesaj sa a an sekirite.
      </p>
    </div>
  `;

  const result = await deliverEmail({
    to,
    toName: safeNamePlain,
    subject,
    text,
    html,
    category: 'TRANSACTIONAL_CRITICAL',
  });

  if (!result.delivered && process.env.NODE_ENV !== 'production') {
    return { delivered: false, previewCode: code.trim() };
  }

  return {
    delivered: result.delivered,
    provider: result.provider,
    usedFallback: result.usedFallback,
  };
}

export async function sendNotificationEmail({
  to,
  userName,
  subject,
  title,
  body,
  ctaLabel,
  ctaUrl,
  category = 'TRANSACTIONAL',
  unsubscribeUrl,
}: SendNotificationEmailParams): Promise<{
  delivered: boolean;
  blockedByQuota?: boolean;
  provider?: MailProviderName;
  usedFallback?: boolean;
}> {
  let safeCtaUrl: string | null = null;
  if (ctaUrl !== undefined) {
    safeCtaUrl = sanitizeTrustedActionUrl(ctaUrl);
    if (!safeCtaUrl) {
      throw new AppError(
        'UNTRUSTED_EMAIL_URL',
        'Lyen aksyon imèl la pa otorize.',
        400
      );
    }
  }

  let safeUnsubscribeUrl: string | null = null;
  if (unsubscribeUrl !== undefined) {
    safeUnsubscribeUrl = sanitizeTrustedActionUrl(unsubscribeUrl);
    if (!safeUnsubscribeUrl) {
      throw new AppError(
        'UNTRUSTED_EMAIL_URL',
        'Lyen dezinbskripsyon an pa otorize.',
        400
      );
    }
  }

  const safeNamePlain = neutralizeUserLinksPlainText(userName);
  const safeTitlePlain = neutralizeUserLinksPlainText(title);
  const safeBodyPlain = neutralizeUserLinksPlainText(body);
  const safeSubject = neutralizeUserLinksPlainText(subject);
  const safeCtaLabelPlain = ctaLabel
    ? neutralizeUserLinksPlainText(ctaLabel)
    : undefined;

  const safeNameHtml = neutralizeUserLinks(userName);
  const safeTitleHtml = neutralizeUserLinks(title);
  const safeBodyHtml = neutralizeUserLinks(body);
  const safeCtaLabelHtml = ctaLabel ? neutralizeUserLinks(ctaLabel) : undefined;

  const textLines = [
    `Bonjou ${safeNamePlain},`,
    '',
    safeTitlePlain,
    safeBodyPlain,
  ];
  if (safeCtaLabelPlain && safeCtaUrl) {
    textLines.push('', `${safeCtaLabelPlain}: ${safeCtaUrl}`);
  }
  if (safeUnsubscribeUrl) {
    textLines.push(
      '',
      `Pou sispann resevwa imèl pwomosyon HTEasy: ${safeUnsubscribeUrl}`
    );
  }

  const ctaHtml =
    safeCtaLabelHtml && safeCtaUrl
      ? `<p style="margin: 24px 0;">
          <a href="${escapeHtml(safeCtaUrl)}" style="display: inline-block; background: #0051c3; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 6px;">
            ${safeCtaLabelHtml}
          </a>
        </p>`
      : '';

  const unsubscribeHtml = safeUnsubscribeUrl
    ? `<p style="font-size: 12px; color: #6b7280; margin-top: 12px;">
        Ou pa vle resevwa imèl pwomosyon ankò?
        <a href="${escapeHtml(safeUnsubscribeUrl)}" style="color: #0051c3; text-decoration: underline;">
          Dezinbskri nan imèl pwomosyon
        </a>
      </p>`
    : '';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
      <h2 style="color: #0051c3; margin-bottom: 12px;">HTEasy Marketplace</h2>
      <p>Bonjou <strong>${safeNameHtml}</strong>,</p>
      <h3 style="margin: 16px 0 8px; color: #111827;">${safeTitleHtml}</h3>
      <p style="line-height: 1.5; color: #374151;">${safeBodyHtml}</p>
      ${ctaHtml}
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="font-size: 12px; color: #9ca3af;">
        HTEasy Marketplace - Achte ak vann an sekirite.
      </p>
      ${unsubscribeHtml}
    </div>
  `;

  const headers: Record<string, string> | undefined = safeUnsubscribeUrl
    ? {
        'List-Unsubscribe': `<${safeUnsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      }
    : undefined;

  return deliverEmail({
    to,
    toName: safeNamePlain,
    subject: safeSubject,
    text: textLines.join('\n'),
    html,
    category,
    headers,
  });
}