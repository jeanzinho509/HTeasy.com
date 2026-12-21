import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { profileService } from '../services/profile.service';
import { AppError } from '../lib/appError';

describe('Security Block 2 — HTTP Hardening, CORS Preflight, Sensitive Files & Contact Change Guards', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalSmsProvider = process.env.SMS_PROVIDER;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    if (originalSmsProvider === undefined) {
      delete process.env.SMS_PROVIDER;
    } else {
      process.env.SMS_PROVIDER = originalSmsProvider;
    }
    vi.restoreAllMocks();
  });

  it('rejects untrusted CORS GET and OPTIONS preflight without Access-Control-Allow-Origin', async () => {
    const getRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil-phishing.example');

    expect(getRes.status).toBe(403);
    expect(getRes.body.code).toBe('CORS_NOT_ALLOWED');
    expect(getRes.headers['access-control-allow-origin']).toBeUndefined();

    const preflightRes = await request(app)
      .options('/api/profile/security/contact-change/request')
      .set('Origin', 'https://evil-phishing.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(preflightRes.status).toBe(403);
    expect(preflightRes.body.code).toBe('CORS_NOT_ALLOWED');
    expect(preflightRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows trusted CORS OPTIONS preflight with credentials and required security headers', async () => {
    const preflightRes = await request(app)
      .options('/api/profile/security/contact-change/request')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set(
        'Access-Control-Request-Headers',
        'Content-Type, X-CSRF-Token, Idempotency-Key'
      );

    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173'
    );
    expect(preflightRes.headers['access-control-allow-credentials']).toBe(
      'true'
    );
  });

  it('returns 404 for sensitive dotfiles, backups, and path traversal without leaking secrets', async () => {
    const sensitivePaths = [
      '/.env',
      '/.env.local',
      '/.env.production',
      '/.git/config',
      '/.git/HEAD',
      '/backup.sql',
      '/dump.sql',
      '/uploads/../.env',
      '/uploads/..%2F.env',
      '/uploads/.env',
    ];

    for (const targetPath of sensitivePaths) {
      const res = await request(app).get(targetPath);
      expect(res.status, `Expected 404 for ${targetPath}`).toBe(404);
      expect(res.text).not.toContain('DATABASE_URL');
      expect(res.text).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(res.text).not.toContain('JWT_SECRET');
    }
  });

  it('blocks PHONE contact change in production when no SMS provider is configured', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SMS_PROVIDER;

    await expect(
      profileService.requestContactChange('user-id-test', {
        type: 'PHONE',
        newValue: '+50937001234',
        currentPassword: 'Password123!',
      })
    ).rejects.toMatchObject({
      code: 'SMS_CHANNEL_UNAVAILABLE',
      statusCode: 503,
    } satisfies Partial<AppError>);
  });

  it('rejects expired or already-used contact change requests on confirmation', async () => {
    vi.spyOn(prisma.sensitiveChangeRequest, 'findFirst').mockResolvedValueOnce(
      null
    );

    await expect(
      profileService.confirmContactChange('user-id-test', {
        requestId: 'req-used-or-expired',
        oldCode: '123456',
        newCode: '654321',
      })
    ).rejects.toMatchObject({
      code: 'INVALID_OR_EXPIRED_CODE',
      statusCode: 400,
    } satisfies Partial<AppError>);
  });
});
