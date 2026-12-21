import 'dotenv/config';
import crypto from 'node:crypto';
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import {
  cleanupTestUsers,
  enrollAndVerifyMfa,
  generateTotpCode,
  promoteUserWithMfa,
} from './helpers/authTestHelper';



describe('Security Block 2 — Supabase Auth, HttpOnly Cookies, CSRF, 2FA, Onboarding & Contact Change', () => {
  const stamp = Date.now();
  const password = 'Password123!';
  const createdUserIds: string[] = [];

  afterAll(async () => {
    await cleanupTestUsers(createdUserIds);
  });

  it('blocks privilege escalation on register and returns generic errors on duplicates and login failures', async () => {
    const email = `sec2.generic.${stamp}@hteasy.test`;
    const phone = `+50937${String(stamp).slice(-6)}`;

    // Tenta forçar role: ADMIN no cadastro -> deve nascer BUYER
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Generic User',
      email,
      phone,
      password,
      role: 'ADMIN',
      wantsToSell: true,
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.user.role).toBe('BUYER');
    expect(regRes.body.user.sellerStatus).toBe('ONBOARDING_PENDING');
    createdUserIds.push(regRes.body.user.id);

    // E-mail duplicado e telefone duplicado retornam o mesmo erro genérico
    const dupEmail = await request(app).post('/api/auth/register').send({
      name: 'Dup Email',
      email,
      password,
    });
    expect(dupEmail.status).toBe(400);
    expect(dupEmail.body.code).toBe('REGISTRATION_FAILED');

    const dupPhone = await request(app).post('/api/auth/register').send({
      name: 'Dup Phone',
      email: `sec2.other.${stamp}@hteasy.test`,
      phone,
      password,
    });
    expect(dupPhone.status).toBe(400);
    expect(dupPhone.body.code).toBe('REGISTRATION_FAILED');

    // Login inexistente vs senha errada retornam exatamente 401 INVALID_CREDENTIALS
    const nonExistent = await request(app).post('/api/auth/login').send({
      email: `does.not.exist.${stamp}@hteasy.test`,
      password,
    });
    const wrongPwd = await request(app).post('/api/auth/login').send({
      email,
      password: 'WrongPassword999!',
    });

    expect(nonExistent.status).toBe(401);
    expect(wrongPwd.status).toBe(401);
    expect(nonExistent.body.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPwd.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('issues HttpOnly cookies, enforces CSRF on cookie mutations, and revokes session on logout', async () => {
    const email = `sec2.cookie.${stamp}@hteasy.test`;

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Cookie User',
      email,
      password,
    });
    expect(regRes.status).toBe(201);
    createdUserIds.push(regRes.body.user.id);

    const setCookies = (regRes.headers['set-cookie'] || []) as string[];
    const accessCookie = setCookies.find((c) =>
      c.startsWith('hteasy_access_token=')
    );
    expect(accessCookie).toBeDefined();
    expect(accessCookie?.toLowerCase()).toContain('httponly');

    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
    const csrfToken = regRes.body.csrfToken as string;
    expect(csrfToken).toBeTruthy();

    // Mutação usando cookie SEM X-CSRF-Token -> bloqueada (403 CSRF_INVALID)
    const noCsrf = await request(app)
      .patch('/api/profile')
      .set('Cookie', cookieHeader)
      .send({ preferredName: 'Should Fail' });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.code).toBe('CSRF_INVALID');

    // Mutação usando cookie COM X-CSRF-Token válido -> permitida (200)
    const withCsrf = await request(app)
      .patch('/api/profile')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken)
      .send({ preferredName: 'Cookie OK' });
    expect(withCsrf.status).toBe(200);
    expect(withCsrf.body.user.preferredName).toBe('Cookie OK');

    // Logout revoga o token no servidor imediatamente
    const token = regRes.body.token as string;
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(afterLogout.status).toBe(401);
  });

  it('enforces mandatory 2FA for sellers/admins, unique documents, and admin approval (Option A)', async () => {
    const candidateEmail = `sec2.cand.${stamp}@hteasy.test`;
    const dupDocEmail = `sec2.dupdoc.${stamp}@hteasy.test`;
    const adminEmail = `sec2.admin.${stamp}@hteasy.test`;
    const sharedDoc = `CIN-${stamp}`;

    const [candRes, dupDocRes, adminRes] = await Promise.all([
      request(app).post('/api/auth/register').send({
        name: 'Seller Candidate',
        email: candidateEmail,
        password,
        wantsToSell: true,
      }),
      request(app).post('/api/auth/register').send({
        name: 'Dup Doc Candidate',
        email: dupDocEmail,
        password,
        wantsToSell: true,
      }),
      request(app).post('/api/auth/register').send({
        name: 'Sec2 Admin',
        email: adminEmail,
        password,
      }),
    ]);

    const candId = candRes.body.user.id as string;
    const dupDocId = dupDocRes.body.user.id as string;
    const adminId = adminRes.body.user.id as string;
    createdUserIds.push(candId, dupDocId, adminId);

    // Verifica e-mail dos candidatos (sem 2FA ainda)
    await prisma.user.updateMany({
      where: { id: { in: [candId, dupDocId] } },
      data: { emailVerified: true },
    });

    // Candidato sem 2FA é bloqueado de enviar solicitação de vendedor
    const noMfaApp = await request(app)
      .post('/api/seller-applications')
      .set('Authorization', `Bearer ${candRes.body.token}`)
      .send({
        storeName: 'Boutik Sekirite',
        storeDescription: 'Pwodwi elektwonik kalite siperyè an Ayiti.',
        businessPhone: '+509 3700-1111',
        businessAddress: '20 Avenue John Brown',
        city: 'Port-au-Prince',
        country: 'Haiti',
        documentType: 'CIN',
        documentNumber: sharedDoc,
      });
    expect(noMfaApp.status).toBe(403);
    expect(noMfaApp.body.code).toBe('MFA_SETUP_REQUIRED');

    // Admin sem 2FA também é bloqueado de acessar /api/admin
    await prisma.user.update({
      where: { id: adminId },
      data: { role: 'ADMIN', emailVerified: true },
    });
    const adminNoMfa = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${adminRes.body.token}`);
    expect(adminNoMfa.status).toBe(403);
    expect(adminNoMfa.body.code).toBe('MFA_SETUP_REQUIRED');

    // Ativa 2FA real para candidato 1, candidato 2 e admin
    const [candMfa, dupMfa, adminMfa] = await Promise.all([
      enrollAndVerifyMfa(candRes.body.token),
      enrollAndVerifyMfa(dupDocRes.body.token),
      promoteUserWithMfa(adminId, adminRes.body.token, 'ADMIN'),
    ]);

    // Candidato 1 envia solicitação com 2FA -> 201
    const submitRes = await request(app)
      .post('/api/seller-applications')
      .set('Authorization', `Bearer ${candMfa.token}`)
      .send({
        storeName: 'Boutik Sekirite',
        storeDescription: 'Pwodwi elektwonik kalite siperyè an Ayiti.',
        businessPhone: '+509 3700-1111',
        businessAddress: '20 Avenue John Brown',
        city: 'Port-au-Prince',
        country: 'Haiti',
        documentType: 'CIN',
        documentNumber: sharedDoc,
      });
    expect(submitRes.status).toBe(201);
    const applicationId = submitRes.body.application.id as string;

    // Candidato 2 tenta reusar o mesmo documento -> 409
    const dupSubmitRes = await request(app)
      .post('/api/seller-applications')
      .set('Authorization', `Bearer ${dupMfa.token}`)
      .send({
        storeName: 'Lòt Boutik',
        storeDescription: 'Tantativ pou itilize menm dokiman idantite a.',
        businessPhone: '+509 3700-2222',
        businessAddress: '30 Rue Capois',
        city: 'Port-au-Prince',
        country: 'Haiti',
        documentType: 'CIN',
        documentNumber: sharedDoc,
      });
    expect(dupSubmitRes.status).toBe(409);
    expect(dupSubmitRes.body.code).toBe('DOCUMENT_ALREADY_IN_USE');

    // Admin aprova candidato 1 -> papel vira SELLER e acesso a /api/seller libera
    const approveRes = await request(app)
      .patch(`/api/seller-applications/admin/${applicationId}/review`)
      .set('Authorization', `Bearer ${adminMfa.token}`)
      .send({ decision: 'APPROVED' });
    expect(approveRes.status).toBe(200);

    const sellerStatsRes = await request(app)
      .get('/api/seller/stats')
      .set('Authorization', `Bearer ${candMfa.token}`);
    expect(sellerStatsRes.status).toBe(200);
  });

  it('blocks direct email/phone edits and enforces dual confirmation + 48h withdrawal lock', async () => {
    const oldEmail = `sec2.old.${stamp}@hteasy.test`;
    const newEmail = `sec2.new.${stamp}@hteasy.test`;

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Contact Change User',
      email: oldEmail,
      password,
    });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.user.id as string;
    const token = regRes.body.token as string;
    createdUserIds.push(userId);

    // Tentativa direta em PATCH /api/profile -> bloqueada
    const directChange = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ email: newEmail });
    expect(directChange.status).toBe(400);
    expect(directChange.body.code).toBe(
      'SENSITIVE_CHANGE_REQUIRES_VERIFICATION'
    );

    // Solicitação com senha incorreta -> 401
    const wrongPassReq = await request(app)
      .post('/api/profile/security/contact-change/request')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'EMAIL',
        newValue: newEmail,
        currentPassword: 'WrongPassword999!',
      });
    expect(wrongPassReq.status).toBe(401);

    // Solicitação válida -> gera 2 códigos (lado antigo e lado novo)
    const reqRes = await request(app)
      .post('/api/profile/security/contact-change/request')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'EMAIL',
        newValue: newEmail,
        currentPassword: password,
      });
    expect(reqRes.status).toBe(201);
    expect(reqRes.body.devOldCode).toHaveLength(6);
    expect(reqRes.body.devNewCode).toHaveLength(6);

    // Confirmação com código errado -> 400
    const badConfirm = await request(app)
      .post('/api/profile/security/contact-change/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({
        requestId: reqRes.body.requestId,
        oldCode: '000000',
        newCode: reqRes.body.devNewCode,
      });
    expect(badConfirm.status).toBe(400);

    // Confirmação válida nos 2 lados -> atualiza e-mail + trava saque por 48h
    const okConfirm = await request(app)
      .post('/api/profile/security/contact-change/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({
        requestId: reqRes.body.requestId,
        oldCode: reqRes.body.devOldCode,
        newCode: reqRes.body.devNewCode,
      });
    expect(okConfirm.status).toBe(200);
    expect(okConfirm.body.user.email).toBe(newEmail);
    expect(okConfirm.body.withdrawalLockedUntil).toBeTruthy();

    const lockMs =
      new Date(okConfirm.body.withdrawalLockedUntil).getTime() - Date.now();
    // Confirma trava de ~48h (entre 47h e 49h)
    expect(lockMs).toBeGreaterThan(47 * 60 * 60 * 1000);
    expect(lockMs).toBeLessThan(49 * 60 * 60 * 1000);

    // Reuso da mesma solicitação de troca de contato deve falhar (uso único)
    const reuseConfirm = await request(app)
      .post('/api/profile/security/contact-change/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({
        requestId: reqRes.body.requestId,
        oldCode: reqRes.body.devOldCode,
        newCode: reqRes.body.devNewCode,
      });
    expect(reuseConfirm.status).toBe(400);
    expect(reuseConfirm.body.code).toBe('INVALID_OR_EXPIRED_CODE');
  });

  it('resumes interrupted 2FA session via /api/auth/me without losing login', async () => {
    const email = `sec2.mfaresume.${stamp}@hteasy.test`;

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'MFA Resume Seller',
      email,
      password,
    });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.user.id as string;
    createdUserIds.push(userId);

    const promoted = await promoteUserWithMfa(
      userId,
      regRes.body.token,
      'SELLER'
    );

    // Novo login começa em aal1 (aguardando código 2FA)
    const loginRes = await request(app).post('/api/auth/login').send({
      email,
      password,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.aal).toBe('aal1');
    expect(loginRes.body.mfaRequired).toBe(true);
    expect(loginRes.body.mfaFactorId).toBe(promoted.factorId);

    const aal1Token = loginRes.body.token as string;

    // Simula app morto / aba recarregada: cliente consulta /api/auth/me com o token aal1
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${aal1Token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.aal).toBe('aal1');
    expect(meRes.body.mfaRequired).toBe(true);
    expect(meRes.body.mfaFactorId).toBe(promoted.factorId);

    // Enquanto não conclui o 2FA, rota privilegiada segue bloqueada (403)
    const blockedSeller = await request(app)
      .get('/api/seller/stats')
      .set('Authorization', `Bearer ${aal1Token}`);
    expect(blockedSeller.status).toBe(403);
    expect(blockedSeller.body.code).toBe('MFA_VERIFICATION_REQUIRED');

    // Usuário cola o código TOTP retomando com o mfaFactorId vindo de /auth/me
    const verifyRes = await request(app)
      .post('/api/auth/mfa/verify')
      .set('Authorization', `Bearer ${aal1Token}`)
      .send({
        factorId: meRes.body.mfaFactorId,
        code: generateTotpCode(promoted.secret),
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.aal).toBe('aal2');

    // Após retomar e concluir o 2FA, acesso ao painel libera
    const okSeller = await request(app)
      .get('/api/seller/stats')
      .set('Authorization', `Bearer ${verifyRes.body.token}`);
    expect(okSeller.status).toBe(200);
  });

  it('enforces single-use and 30-minute expiration on password reset tokens', async () => {
    const email = `sec2.reset.${stamp}@hteasy.test`;

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Reset User',
      email,
      password,
    });
    expect(regRes.status).toBe(201);
    const userId = regRes.body.user.id as string;
    createdUserIds.push(userId);

    const reqRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email });
    expect(reqRes.status).toBe(200);
    expect(reqRes.body.sent).toBe(true);

    const record = await prisma.passwordResetToken.findFirst({
      where: { userId, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    expect(record).not.toBeNull();

    // Confirma janela de expiração de 30 minutos (não 1 hora)
    const ttlMs = record!.expiresAt.getTime() - record!.createdAt.getTime();
    expect(ttlMs).toBeGreaterThan(29 * 60 * 1000);
    expect(ttlMs).toBeLessThanOrEqual(31 * 60 * 1000);

    // Garante teste determinístico mesmo se SMTP estiver ativo no ambiente
    let rawToken: string;
    if (typeof reqRes.body.devResetUrl === 'string') {
      rawToken = new URL(reqRes.body.devResetUrl).searchParams.get('token')!;
    } else {
      rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto
        .createHash('sha256')
        .update(rawToken)
        .digest('hex');
      await prisma.passwordResetToken.update({
        where: { id: record!.id },
        data: { tokenHash },
      });
    }
    expect(rawToken).toBeTruthy();

    const firstUse = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, newPassword: 'NewPassword456!' });
    expect(firstUse.status).toBe(200);

    // Reuso do mesmo token deve falhar (uso único)
    const secondUse = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, newPassword: 'AnotherPassword789!' });
    expect(secondUse.status).toBe(400);
    expect(secondUse.body.code).toBe('INVALID_OR_EXPIRED_TOKEN');

    // Simula token expirado (> 30 min) e confirma recusa incondicional
    const expiredRawToken = crypto.randomBytes(32).toString('hex');
    const expiredHash = crypto
      .createHash('sha256')
      .update(expiredRawToken)
      .digest('hex');
    await prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash: expiredHash,
        expiresAt: new Date(Date.now() - 60 * 1000),
      },
    });

    const expiredRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: expiredRawToken, newPassword: 'ExpiredPassword123!' });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.code).toBe('INVALID_OR_EXPIRED_TOKEN');
  });

  it('rejects untrusted CORS origins (GET and OPTIONS preflight) without exposing Access-Control-Allow-Origin', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://site-malicioso.example');

    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();

    const preflight = await request(app)
      .options('/api/profile/security/contact-change/request')
      .set('Origin', 'https://site-malicioso.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(preflight.status).toBe(403);
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('never exposes sensitive files (.env, .git, backups, or path traversal) via web', async () => {
    const sensitivePaths = [
      '/.env',
      '/.git/config',
      '/backup.sql',
      '/uploads/../.env',
      '/uploads/..%2F.env',
    ];

    for (const targetPath of sensitivePaths) {
      const res = await request(app).get(targetPath);
      expect(res.status).toBe(404);
      expect(res.text).not.toContain('DATABASE_URL');
      expect(res.text).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    }
  });
});