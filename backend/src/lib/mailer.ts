import nodemailer from 'nodemailer';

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

interface SendNotificationEmailParams {
  to: string;
  userName: string;
  subject: string;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

interface RawEmailPayload {
  to: string;
  toName?: string;
  subject: string;
  text: string;
  html: string;
}

function isBrevoConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY?.trim());
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
  );
}

function isMailProviderConfigured(): boolean {
  return isBrevoConfigured() || isSmtpConfigured();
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

async function deliverEmail({
  to,
  toName,
  subject,
  text,
  html,
}: RawEmailPayload): Promise<boolean> {
  const from =
    process.env.EMAIL_FROM || 'HTEasy Marketplace <no-reply@hteasy.com>';

  if (isBrevoConfigured()) {
    const sender = parseSender(from);
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': process.env.BREVO_API_KEY!.trim(),
      },
      body: JSON.stringify({
        sender,
        to: [{ email: to, ...(toName ? { name: toName } : {}) }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Brevo API error (${response.status}): ${errorText}`
      );
    }

    return true;
  }

  if (isSmtpConfigured()) {
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html,
    });

    return true;
  }

  return false;
}

export async function sendPasswordResetEmail({
  to,
  userName,
  resetUrl,
}: SendPasswordResetEmailParams): Promise<{ delivered: boolean; previewUrl?: string }> {
  const subject = 'HTEasy | Reyinisyalize modpas ou / Redefinir senha';
  const text = [
    `Bonjou ${userName},`,
    '',
    'Nou resevwa yon demann pou chanje modpas kont HTEasy ou a.',
    `Klike sou lyen sa a (valid pandan 1 èdtan): ${resetUrl}`,
    '',
    'Si se pa ou ki fè demann sa a, inyore imèl sa a.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
      <h2 style="color: #0051c3; margin-bottom: 12px;">HTEasy Marketplace</h2>
      <p>Bonjou <strong>${userName}</strong>,</p>
      <p>Nou resevwa yon demann pou reyinisyalize modpas kont ou a.</p>
      <p style="margin: 24px 0;">
        <a href="${resetUrl}" style="display: inline-block; background: #0051c3; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 8px;">
          Chanje modpas mwen
        </a>
      </p>
      <p style="font-size: 13px; color: #6b7280;">
        Lyen sa a ap ekspire nan <strong>1 èdtan</strong>. Si bouton an pa mache, kopye adrès sa a nan navigatè ou:<br/>
        <a href="${resetUrl}" style="color: #0051c3;">${resetUrl}</a>
      </p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="font-size: 12px; color: #9ca3af;">
        Si se pa ou ki fè demann sa a, ou ka inyore mesaj sa a an sekirite.
      </p>
    </div>
  `;

  if (!isMailProviderConfigured()) {
    console.log('\n========================================');
    console.log('[HTEasy Mailer - Modo Dev sem provedor de e-mail]');
    console.log(`Para: ${to}`);
    console.log(`Link de redefinição: ${resetUrl}`);
    console.log('========================================\n');
    return { delivered: false, previewUrl: resetUrl };
  }

  await deliverEmail({ to, toName: userName, subject, text, html });
  return { delivered: true };
}

export async function sendEmailVerificationCode({
  to,
  userName,
  code,
}: SendVerificationCodeEmailParams): Promise<{ delivered: boolean; previewCode?: string }> {
  const subject = 'HTEasy | Kòd verifikasyon kont ou a';
  const text = [
    `Bonjou ${userName},`,
    '',
    'Mèsi paske ou kreye yon kont sou HTEasy Marketplace.',
    `Kòd verifikasyon ou a se: ${code}`,
    '',
    'Kòd sa a valid pandan 15 minit. Si se pa ou ki kreye kont sa a, inyore imèl sa a.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
      <h2 style="color: #0051c3; margin-bottom: 12px;">HTEasy Marketplace</h2>
      <p>Bonjou <strong>${userName}</strong>,</p>
      <p>Mèsi paske ou enskri sou HTEasy. Antre kòd 6 chif sa a pou konfime adrès imèl ou:</p>
      <div style="margin: 24px 0; padding: 16px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; text-align: center;">
        <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0051c3;">${code}</span>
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

  if (!isMailProviderConfigured()) {
    console.log('\n========================================');
    console.log('[HTEasy Mailer - Modo Dev sem provedor de e-mail]');
    console.log(`Para: ${to}`);
    console.log(`Código de verificação: ${code}`);
    console.log('========================================\n');
    return { delivered: false, previewCode: code };
  }

  await deliverEmail({ to, toName: userName, subject, text, html });
  return { delivered: true };
}

export async function sendNotificationEmail({
  to,
  userName,
  subject,
  title,
  body,
  ctaLabel,
  ctaUrl,
}: SendNotificationEmailParams): Promise<{ delivered: boolean }> {
  const textLines = [`Bonjou ${userName},`, '', title, body];
  if (ctaLabel && ctaUrl) {
    textLines.push('', `${ctaLabel}: ${ctaUrl}`);
  }

  const ctaHtml =
    ctaLabel && ctaUrl
      ? `<p style="margin: 24px 0;">
          <a href="${ctaUrl}" style="display: inline-block; background: #0051c3; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 6px;">
            ${ctaLabel}
          </a>
        </p>`
      : '';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
      <h2 style="color: #0051c3; margin-bottom: 12px;">HTEasy Marketplace</h2>
      <p>Bonjou <strong>${userName}</strong>,</p>
      <h3 style="margin: 16px 0 8px; color: #111827;">${title}</h3>
      <p style="line-height: 1.5; color: #374151;">${body}</p>
      ${ctaHtml}
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="font-size: 12px; color: #9ca3af;">
        HTEasy Marketplace - Achte ak vann an sekirite.
      </p>
    </div>
  `;

  if (!isMailProviderConfigured()) {
    console.log('\n========================================');
    console.log('[HTEasy Mailer - Notificação Dev sem provedor de e-mail]');
    console.log(`Para: ${to}`);
    console.log(`Assunto: ${subject}`);
    console.log(`Mensagem: ${title} | ${body}`);
    if (ctaUrl) console.log(`Link: ${ctaUrl}`);
    console.log('========================================\n');
    return { delivered: false };
  }

  await deliverEmail({
    to,
    toName: userName,
    subject,
    text: textLines.join('\n'),
    html,
  });
  return { delivered: true };
}