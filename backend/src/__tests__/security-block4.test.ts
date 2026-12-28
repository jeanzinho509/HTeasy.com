import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import nodemailer from 'nodemailer';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import * as supabaseLib from '../lib/supabase';
import {
  escapeHtml,
  maskEmail,
  neutralizeUserLinks,
  sanitizeTrustedActionUrl,
} from '../lib/emailSanitizer';
import { redactForLog, redactString } from '../lib/logRedactor';
import {
  getEmailDailyUsageSummary,
  resetEmailQuotaStateForTests,
  sendEmailVerificationCode,
  sendNotificationEmail,
  sendPasswordResetEmail,
  setEmailQuotaCountForTests,
} from '../lib/mailer';
import { deriveUnsubscribeToken } from '../lib/unsubscribeToken';
import { errorHandler } from '../middlewares/errorHandler';
import { resetAllRateLimitersForTests } from '../middlewares/rateLimiter';
import { couponService } from '../services/coupon.service';
import { notificationService } from '../services/notification.service';

const originalEnv = { ...process.env };

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, originalEnv);
}

describe('Security Block 4 - Messaging Security, Zero-Secret Logs, Email Quota Plan B, Rate Limits, Turnstile & Unsubscribe', () => {
  beforeEach(async () => {
    restoreEnv();
    process.env.NODE_ENV = 'test';
    process.env.FRONTEND_URL = 'http://localhost:5173';
    delete process.env.BREVO_API_KEY;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.TURNSTILE_REQUIRED;
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.FORCE_STRICT_RATE_LIMIT;
    resetEmailQuotaStateForTests();
    await resetAllRateLimitersForTests();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    restoreEnv();
    resetEmailQuotaStateForTests();
    await resetAllRateLimitersForTests();
  });

  describe('1. HTML Injection & Phishing Protection in Emails', () => {
    it('escapes HTML tags and neutralizes user-supplied links in email content while blocking untrusted action URLs', async () => {
      expect(escapeHtml(`<script>alert("x")</script> & 'test'`)).toBe(
        '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;test&#39;'
      );

      const neutralized = neutralizeUserLinks(
        'Acesse https://phishing.test/login ou www.golpe.com e clique <a href="https://evil.test">aqui</a>'
      );
      expect(neutralized).not.toContain('<a ');
      expect(neutralized).not.toContain('https://phishing.test');
      expect(neutralized).not.toContain('www.golpe.com');
      expect(neutralized).toContain('https[:]//phishing[.]test');
      expect(neutralized).toContain('www[.]golpe[.]com');

      expect(sanitizeTrustedActionUrl('javascript:alert(1)')).toBeNull();
      expect(sanitizeTrustedActionUrl('data:text/html,<script>1</script>')).toBeNull();
      expect(sanitizeTrustedActionUrl('https://evil.test/steal')).toBeNull();
      expect(
        sanitizeTrustedActionUrl('http://localhost:5173/orders/123?tab=details')
      ).toBe('http://localhost:5173/orders/123?tab=details');

      // Configura Brevo mockada para inspecionar HTML/texto final enviado
      process.env.BREVO_API_KEY = 'brevo-test-key';
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        text: async () => '{"messageId":"brevo-1"}',
      });
      vi.stubGlobal('fetch', fetchMock);
      vi.spyOn(prisma.emailDailyUsage, 'findUnique').mockResolvedValue(null);
      vi.spyOn(prisma.emailDailyUsage, 'upsert').mockResolvedValue({} as never);

      const result = await sendNotificationEmail({
        to: 'buyer@hteasy.test',
        userName: '<script>alert(1)</script><a href="https://evil.test">clique</a>',
        subject: 'Oferta especial — teste',
        title: 'Promo <b>fake</b>',
        body: 'Confira https://phishing.test/roubo e www.malicioso.com agora.',
        ctaLabel: 'Ver pedido',
        ctaUrl: 'http://localhost:5173/orders/ord-1',
        category: 'TRANSACTIONAL',
      });

      expect(result.delivered).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      const payload = JSON.parse(String(init.body)) as {
        subject: string;
        htmlContent: string;
        textContent: string;
      };

      expect(payload.htmlContent).not.toContain('<script>');
      expect(payload.htmlContent).not.toContain('<a href="https://evil.test"');
      expect(payload.htmlContent).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(payload.htmlContent).not.toContain('https://phishing.test');
      expect(payload.htmlContent).toContain('https[:]//phishing[.]test');
      expect(payload.htmlContent).toContain('www[.]malicioso[.]com');
      expect(payload.htmlContent).toContain('http://localhost:5173/orders/ord-1');
      // Zero travessao longo (em-dash)
      expect(payload.subject).not.toContain('\u2014');
      expect(payload.htmlContent).not.toContain('\u2014');
      expect(payload.textContent).not.toContain('\u2014');

      // Rejeita ctaUrl com javascript: ou dominio externo arbitrario
      await expect(
        sendNotificationEmail({
          to: 'buyer@hteasy.test',
          userName: 'Maria',
          subject: 'Teste',
          title: 'Teste',
          body: 'Corpo',
          ctaUrl: 'javascript:alert(1)',
        })
      ).rejects.toMatchObject({ code: 'UNTRUSTED_EMAIL_URL', statusCode: 400 });

      await expect(
        sendNotificationEmail({
          to: 'buyer@hteasy.test',
          userName: 'Maria',
          subject: 'Teste',
          title: 'Teste',
          body: 'Corpo',
          ctaUrl: 'https://evil-phishing.example/login',
        })
      ).rejects.toMatchObject({ code: 'UNTRUSTED_EMAIL_URL', statusCode: 400 });
    });
  });

  describe('2. Zero Secrets in Logs and Centralized Redaction', () => {
    it('never leaks 6-digit codes, reset tokens, HTE pickup codes, passwords, cookies, or Bearer tokens to console logs', async () => {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const secretCode = '849201';
      const secretResetToken = 'supersecretresettoken9876543210abcdef';
      const secretPickupCode = 'HTE-AB12CD';
      const secretEmail = 'victim.secret@hteasy.test';
      const secretPassword = 'MyUltraSecretPassword!99';
      const secretBearer = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyMSJ9.signature123';
      const secretCookie = 'hteasy_access_token=topsecretcookievalue';

      const verifyRes = await sendEmailVerificationCode({
        to: secretEmail,
        userName: 'Jean',
        code: secretCode,
      });
      expect(verifyRes.delivered).toBe(false);
      expect(verifyRes.previewCode).toBe(secretCode);

      const resetRes = await sendPasswordResetEmail({
        to: secretEmail,
        userName: 'Jean',
        resetUrl: `http://localhost:5173/reset-password?token=${secretResetToken}`,
      });
      expect(resetRes.delivered).toBe(false);
      expect(resetRes.previewUrl).toContain(secretResetToken);

      await sendNotificationEmail({
        to: secretEmail,
        userName: 'Jean',
        subject: 'Retirada pronta',
        title: 'Seu pedido chegou',
        body: `Apresente o codigo ${secretPickupCode} para retirar.`,
      });

      // Testa errorHandler com headers e payload sensiveis
      const fakeReq = {
        method: 'POST',
        originalUrl: `/api/auth/reset-password?token=${secretResetToken}`,
        path: '/api/auth/reset-password',
        headers: {
          authorization: `Bearer ${secretBearer}`,
          cookie: secretCookie,
        },
        body: {
          password: secretPassword,
          pickupCode: secretPickupCode,
        },
      } as unknown as Request;

      const jsonMock = vi.fn();
      const statusMock = vi.fn().mockReturnValue({ json: jsonMock });
      const fakeRes = { status: statusMock } as unknown as Response;
      const fakeNext = vi.fn() as NextFunction;

      errorHandler(
        new Error(
          `Failure with password=${secretPassword}, token=${secretResetToken}, code ${secretCode}, pickup ${secretPickupCode}`
        ),
        fakeReq,
        fakeRes,
        fakeNext
      );

      expect(statusMock).toHaveBeenCalledWith(500);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'INTERNAL_ERROR' })
      );

      const allLogOutput = [
        ...logSpy.mock.calls,
        ...infoSpy.mock.calls,
        ...warnSpy.mock.calls,
        ...errorSpy.mock.calls,
      ]
        .map((args) => JSON.stringify(args))
        .join('\n');

      expect(allLogOutput).not.toContain(secretCode);
      expect(allLogOutput).not.toContain(secretResetToken);
      expect(allLogOutput).not.toContain(secretPickupCode);
      expect(allLogOutput).not.toContain(secretEmail);
      expect(allLogOutput).not.toContain(secretPassword);
      expect(allLogOutput).not.toContain(secretBearer);
      expect(allLogOutput).not.toContain('topsecretcookievalue');

      // Verifica redactor direto
      expect(maskEmail(secretEmail)).toBe('vi***@hteasy.test');
      expect(redactString(`Code ${secretCode} and ${secretPickupCode}`)).not.toContain(
        secretCode
      );
      expect(
        redactForLog({
          password: secretPassword,
          refreshToken: 'ref-123',
          accountNumber: '1234567890',
          safeField: 'ok',
        })
      ).toEqual({
        password: '[REDACTED]',
        refreshToken: '[REDACTED]',
        accountNumber: '[REDACTED]',
        safeField: 'ok',
      });
    });
  });

  describe('3. Daily Email Quota Monitor & Automatic Plan B Provider Failover', () => {
    it('pauses MARKETING emails above reserve threshold while keeping TRANSACTIONAL_CRITICAL operational, and fails over from Brevo to SMTP on 5xx', async () => {
      process.env.EMAIL_DAILY_LIMIT = '10';
      process.env.EMAIL_DAILY_WARN_PERCENT = '80';
      process.env.EMAIL_MARKETING_RESERVE_PERCENT = '85';
      process.env.BREVO_API_KEY = 'brevo-primary-key';
      process.env.SMTP_HOST = 'smtp.backup.test';
      process.env.SMTP_PORT = '587';
      process.env.SMTP_USER = 'backup-user';
      process.env.SMTP_PASS = 'backup-pass';

      vi.spyOn(prisma.emailDailyUsage, 'findUnique').mockResolvedValue(null);
      vi.spyOn(prisma.emailDailyUsage, 'upsert').mockResolvedValue({} as never);
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        text: async () => '{"messageId":"brevo-ok"}',
      });
      vi.stubGlobal('fetch', fetchMock);

      // Simula uso diario em 9/10 (90% >= 85% reserve)
      setEmailQuotaCountForTests({ totalSent: 9, transactionalSent: 9 });

      const marketingRes = await sendNotificationEmail({
        to: 'buyer@hteasy.test',
        userName: 'Ana',
        subject: 'Cupom 20%',
        title: 'Promo semanal',
        body: 'Use o cupom HTE20.',
        category: 'MARKETING',
      });

      expect(marketingRes.delivered).toBe(false);
      expect(marketingRes.blockedByQuota).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();

      // E-mail transacional critico continua liberado mesmo acima da reserva de marketing
      const criticalRes = await sendEmailVerificationCode({
        to: 'buyer@hteasy.test',
        userName: 'Ana',
        code: '654321',
      });
      expect(criticalRes.delivered).toBe(true);
      expect(criticalRes.provider).toBe('brevo');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const summaryBeforeFailover = await getEmailDailyUsageSummary();
      expect(summaryBeforeFailover.marketingPaused).toBe(true);
      expect(summaryBeforeFailover.marketingBlocked).toBe(1);
      expect(summaryBeforeFailover.criticalSent).toBe(1);
      expect(summaryBeforeFailover.fallbackConfigured).toBe(true);

      // Agora testa Plano B: Brevo retorna 503 -> fallback automatico para SMTP com headers RFC 8058 e timeouts de 10s
      resetEmailQuotaStateForTests();
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 503,
        text: async () => 'Service Unavailable',
      });

      const sendMailMock = vi.fn().mockResolvedValue({ messageId: 'smtp-planb-1' });
      const createTransportSpy = vi
        .spyOn(nodemailer, 'createTransport')
        .mockReturnValue({ sendMail: sendMailMock } as never);

      const unsubscribeUrl = `http://localhost:5173/unsubscribe?token=${'a'.repeat(64)}`;
      const fallbackRes = await sendNotificationEmail({
        to: 'buyer@hteasy.test',
        userName: 'Ana',
        subject: 'Promocao especial',
        title: 'Oferta da semana',
        body: 'Aproveite o desconto.',
        category: 'MARKETING',
        unsubscribeUrl,
      });

      expect(fallbackRes.delivered).toBe(true);
      expect(fallbackRes.provider).toBe('smtp');
      expect(fallbackRes.usedFallback).toBe(true);
      expect(createTransportSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 10_000,
        })
      );
      expect(sendMailMock).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            'List-Unsubscribe': `<${unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          }),
        })
      );

      const summaryAfterFailover = await getEmailDailyUsageSummary();
      expect(summaryAfterFailover.fallbackUsed).toBe(1);
    });
  });

  describe('4. Blocking Emails to Unverified Accounts (emailVerified: false)', () => {
    it('creates in-app notification without sending email when emailVerified is false, and filters promotional broadcasts strictly', async () => {
      process.env.BREVO_API_KEY = 'brevo-test-key';
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        text: async () => '{"messageId":"should-not-happen"}',
      });
      vi.stubGlobal('fetch', fetchMock);

      const createNotificationSpy = vi
        .spyOn(prisma.notification, 'create')
        .mockResolvedValue({
          id: 'notif-1',
          userId: 'user-unverified',
          type: 'ORDER_UPDATE',
          title: 'Pedido atualizado',
          body: 'Seu pedido foi atualizado.',
          data: null,
          readAt: null,
          createdAt: new Date(),
        } as never);

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        name: 'Usuario Nao Verificado',
        email: 'unverified@hteasy.test',
        emailVerified: false,
        marketingEmailsEnabled: true,
        expoPushToken: null,
      } as never);

      await notificationService.createAndDispatch({
        userId: 'user-unverified',
        type: 'ORDER_UPDATE',
        title: 'Pedido atualizado',
        body: 'Seu pedido foi atualizado.',
        sendEmail: true,
      });

      expect(createNotificationSpy).toHaveBeenCalledTimes(1);
      expect(fetchMock).not.toHaveBeenCalled();

      // Verifica que broadcast promocional exige isActive + emailVerified + marketingEmailsEnabled
      const findManySpy = vi
        .spyOn(prisma.user, 'findMany')
        .mockResolvedValue([] as never);

      const broadcastResult = await couponService.broadcastPromotion({
        title: 'Desconto de Natal',
        body: 'Economize 15% hoje.',
        sendEmail: true,
      });

      expect(broadcastResult.targetedUsers).toBe(0);
      expect(broadcastResult.sentCount).toBe(0);
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            isActive: true,
            emailVerified: true,
            marketingEmailsEnabled: true,
          },
        })
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('5. Multi-layer Rate Limits, Catalog Anti-Scraping & Upload Limiter', () => {
    it('returns 429 RATE_LIMITED with Retry-After on excessive forgot-password/resend, catalog scraping, and uploads', async () => {
      process.env.FORCE_STRICT_RATE_LIMIT = 'true';
      process.env.RATE_LIMIT_RECIPIENT_MAX = '2';
      process.env.RATE_LIMIT_RECIPIENT_TARGET_MAX = '10';
      process.env.RATE_LIMIT_AUTH_MAX = '50';
      process.env.RATE_LIMIT_API_MAX = '100';
      process.env.RATE_LIMIT_CATALOG_MAX = '2';
      process.env.RATE_LIMIT_UPLOAD_MAX = '2';

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
      vi.spyOn(prisma.product, 'findMany').mockResolvedValue([] as never);
      vi.spyOn(prisma.product, 'count').mockResolvedValue(0);

      // 5a. Por IP + destinatario em /api/auth/forgot-password
      const forgot1 = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'victim@hteasy.test' });
      const forgot2 = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'victim@hteasy.test' });
      const forgot3 = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'victim@hteasy.test' });

      expect(forgot1.status).toBe(200);
      expect(forgot2.status).toBe(200);
      expect(forgot3.status).toBe(429);
      expect(forgot3.body.code).toBe('RATE_LIMITED');
      expect(Number(forgot3.headers['retry-after'])).toBeGreaterThan(0);

      // 5b. Por IP + destinatario em /api/auth/resend-verification
      const resend1 = await request(app)
        .post('/api/auth/resend-verification')
        .send({ email: 'resend@hteasy.test' });
      const resend2 = await request(app)
        .post('/api/auth/resend-verification')
        .send({ email: 'resend@hteasy.test' });
      const resend3 = await request(app)
        .post('/api/auth/resend-verification')
        .send({ email: 'resend@hteasy.test' });

      expect(resend1.status).toBe(200);
      expect(resend2.status).toBe(200);
      expect(resend3.status).toBe(429);
      expect(resend3.body.code).toBe('RATE_LIMITED');
      expect(Number(resend3.headers['retry-after'])).toBeGreaterThan(0);

      // 5c. Anti-raspagem em GET /api/products
      const cat1 = await request(app).get('/api/products');
      const cat2 = await request(app).get('/api/products');
      const cat3 = await request(app).get('/api/products');

      expect(cat1.status).toBe(200);
      expect(cat2.status).toBe(200);
      expect(cat3.status).toBe(429);
      expect(cat3.body.code).toBe('RATE_LIMITED');
      expect(Number(cat3.headers['retry-after'])).toBeGreaterThan(0);

      // 5d. Limitador dedicado em POST /api/uploads
      vi.spyOn(supabaseLib, 'getSupabaseAdmin').mockReturnValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'supa-upload-user' } },
            error: null,
          }),
        },
      } as never);
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 'user-upload-1',
        supabaseUserId: 'supa-upload-user',
        role: 'SELLER',
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: true,
      } as never);

      const up1 = await request(app)
        .post('/api/uploads')
        .set('Authorization', 'Bearer valid-upload-token');
      const up2 = await request(app)
        .post('/api/uploads')
        .set('Authorization', 'Bearer valid-upload-token');
      const up3 = await request(app)
        .post('/api/uploads')
        .set('Authorization', 'Bearer valid-upload-token');

      // Primeiras 2 passam pelo rate limit e chegam no handler (400 NO_FILE_UPLOADED)
      expect(up1.status).toBe(400);
      expect(up2.status).toBe(400);
      expect(up3.status).toBe(429);
      expect(up3.body.code).toBe('RATE_LIMITED');
      expect(Number(up3.headers['retry-after'])).toBeGreaterThan(0);
    });
  });

  describe('6. Cloudflare Turnstile Captcha on Public Forms', () => {
    it('blocks Web requests missing or failing Turnstile token with 400 CAPTCHA_FAILED, accepts valid token, and preserves native Mobile compatibility', async () => {
      process.env.TURNSTILE_REQUIRED = 'true';
      process.env.TURNSTILE_SECRET_KEY = 'turnstile-secret-test';

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);

      // Web sem token -> 400 CAPTCHA_FAILED
      const missingRes = await request(app)
        .post('/api/auth/forgot-password')
        .set('Origin', 'http://localhost:5173')
        .send({ email: 'captcha@hteasy.test' });

      expect(missingRes.status).toBe(400);
      expect(missingRes.body.code).toBe('CAPTCHA_FAILED');

      // Web com token rejeitado pela Cloudflare -> 400 CAPTCHA_FAILED
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ success: true }),
        });
      vi.stubGlobal('fetch', fetchMock);

      const failedRes = await request(app)
        .post('/api/auth/forgot-password')
        .set('Origin', 'http://localhost:5173')
        .send({ email: 'captcha@hteasy.test', captchaToken: 'bad-token' });

      expect(failedRes.status).toBe(400);
      expect(failedRes.body.code).toBe('CAPTCHA_FAILED');

      // Web com token valido -> 200 { sent: true }
      const okRes = await request(app)
        .post('/api/auth/forgot-password')
        .set('Origin', 'http://localhost:5173')
        .set('X-Captcha-Token', 'good-turnstile-token')
        .send({ email: 'captcha@hteasy.test' });

      expect(okRes.status).toBe(200);
      expect(okRes.body.sent).toBe(true);
      expect(fetchMock).toHaveBeenCalledWith(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        expect.objectContaining({ method: 'POST' })
      );

      // App Mobile nativo sem Origin (antes do PR 2/2) continua funcional
      const mobileRes = await request(app)
        .post('/api/auth/resend-verification')
        .send({ email: 'mobile@hteasy.test' });

      expect(mobileRes.status).toBe(200);
      expect(mobileRes.body.sent).toBe(true);
    });
  });

  describe('7. Secure Per-User Unsubscribe Flow & Privacy Preference', () => {
    it('rejects invalid tokens, keeps GET /verify read-only, disables marketingEmailsEnabled on POST, and blocks future marketing emails', async () => {
      process.env.UNSUBSCRIBE_TOKEN_SECRET = 'test-unsub-secret-key';

      const userId = '11111111-1111-4111-8111-111111111111';
      const tokenId = '22222222-2222-4222-8222-222222222222';
      const validToken = deriveUnsubscribeToken(userId, tokenId);
      const tokenHash = crypto
        .createHash('sha256')
        .update(validToken)
        .digest('hex');

      let marketingEmailsEnabledState = true;

      vi.spyOn(prisma.emailUnsubscribeToken, 'findUnique').mockImplementation(
        (async (args: { where: { tokenHash?: string } }) => {
          if (args.where.tokenHash === tokenHash) {
            return {
              id: tokenId,
              userId,
              tokenHash,
              user: {
                id: userId,
                email: 'jean.promo@hteasy.test',
                marketingEmailsEnabled: marketingEmailsEnabledState,
                isActive: true,
              },
            };
          }
          return null;
        }) as never
      );

      const userUpdateSpy = vi
        .spyOn(prisma.user, 'update')
        .mockImplementation((async (args: { data: { marketingEmailsEnabled?: boolean } }) => {
          if (typeof args.data.marketingEmailsEnabled === 'boolean') {
            marketingEmailsEnabledState = args.data.marketingEmailsEnabled;
          }
          return {
            id: userId,
            marketingEmailsEnabled: marketingEmailsEnabledState,
          };
        }) as never);

      // Token invalido -> 400 INVALID_UNSUBSCRIBE_TOKEN
      const invalidVerify = await request(app).get(
        '/api/notifications/unsubscribe/verify?token=not-a-valid-token'
      );
      expect(invalidVerify.status).toBe(400);
      expect(invalidVerify.body.code).toBe('INVALID_UNSUBSCRIBE_TOKEN');

      // GET /verify com token valido -> 200 e NAO altera estado no banco
      const verifyOk = await request(app).get(
        `/api/notifications/unsubscribe/verify?token=${validToken}`
      );
      expect(verifyOk.status).toBe(200);
      expect(verifyOk.body).toEqual({
        valid: true,
        maskedEmail: 'je***@hteasy.test',
        marketingEmailsEnabled: true,
      });
      expect(userUpdateSpy).not.toHaveBeenCalled();

      // POST /unsubscribe -> 200 e desativa marketingEmailsEnabled
      const unsubRes = await request(app)
        .post('/api/notifications/unsubscribe')
        .send({ token: validToken });

      expect(unsubRes.status).toBe(200);
      expect(unsubRes.body).toEqual({ unsubscribed: true });
      expect(userUpdateSpy).toHaveBeenCalledWith({
        where: { id: userId },
        data: { marketingEmailsEnabled: false },
      });
      expect(marketingEmailsEnabledState).toBe(false);

      // Tambem suporta RFC 8058 One-Click via query string ?token=...
      const oneClickRes = await request(app)
        .post(`/api/notifications/unsubscribe?token=${validToken}`)
        .send('List-Unsubscribe=One-Click');
      expect(oneClickRes.status).toBe(200);
      expect(oneClickRes.body).toEqual({ unsubscribed: true });

      // Novo e-mail promocional para o usuario descadastrado NAO e disparado
      process.env.BREVO_API_KEY = 'brevo-test-key';
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      vi.spyOn(prisma.notification, 'create').mockResolvedValue({
        id: 'notif-promo-1',
        userId,
        type: 'PROMOTION',
        title: 'Nova oferta',
        body: 'Confira',
        data: null,
        readAt: null,
        createdAt: new Date(),
      } as never);

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        name: 'Jean',
        email: 'jean.promo@hteasy.test',
        emailVerified: true,
        marketingEmailsEnabled: marketingEmailsEnabledState,
        expoPushToken: null,
      } as never);

      await notificationService.createAndDispatch({
        userId,
        type: 'PROMOTION',
        title: 'Nova oferta',
        body: 'Confira',
        sendEmail: true,
      });

      expect(fetchMock).not.toHaveBeenCalled();

      // Usuario autenticado pode reativar marketingEmailsEnabled via PATCH /api/profile/privacy
      vi.spyOn(supabaseLib, 'getSupabaseAdmin').mockReturnValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'supa-unsub-user' } },
            error: null,
          }),
        },
      } as never);
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: userId,
        supabaseUserId: 'supa-unsub-user',
        role: 'BUYER',
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: false,
      } as never);

      const privacyRes = await request(app)
        .patch('/api/profile/privacy')
        .set('Authorization', 'Bearer valid-privacy-token')
        .send({ marketingEmailsEnabled: true });

      expect(privacyRes.status).toBe(200);
      expect(privacyRes.body.user.marketingEmailsEnabled).toBe(true);
    });
  });
});
