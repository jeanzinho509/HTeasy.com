import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import * as supabaseLib from '../lib/supabase';
import * as cloudinaryLib from '../lib/cloudinary';
import { withRlsContext, withSystemRlsContext } from '../lib/rls';
import {
  ANONYMIZED_PLACEHOLDER,
  DATA_RETENTION_POLICIES,
  purgeExpiredRecipientData,
} from '../lib/dataRetention';
import { recordAuditEvent } from '../services/audit.service';
import { escapeCsvCell, serializeRowsToCsv } from '../services/adminExport.service';

const MIGRATION_PATH = path.resolve(
  __dirname,
  '../../prisma/migrations/20261229160000_add_rls_audit_logs_and_admin_exports/migration.sql'
);
const SCHEMA_PATH = path.resolve(__dirname, '../../prisma/schema.prisma');

function makeFakeJwt(aal: 'aal1' | 'aal2' = 'aal2'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'supa-user', aal, exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  return `${header}.${payload}.fakesig`;
}

function mockAuthenticatedUser(user: {
  id: string;
  supabaseUserId: string;
  role: 'BUYER' | 'SELLER' | 'ADMIN';
  emailVerified?: boolean;
  twoFactorEnabled?: boolean;
}) {
  vi.spyOn(supabaseLib, 'getSupabaseAdmin').mockReturnValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: user.supabaseUserId } },
        error: null,
      }),
    },
  } as never);

  vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
    id: user.id,
    supabaseUserId: user.supabaseUserId,
    role: user.role,
    isActive: true,
    emailVerified: user.emailVerified ?? true,
    twoFactorEnabled: user.twoFactorEnabled ?? true,
  } as never);
}

function parseSchemaTables(schemaContent: string): string[] {
  const tables: string[] = [];
  const modelRegex = /model\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  let match: RegExpExecArray | null;
  while ((match = modelRegex.exec(schemaContent)) !== null) {
    const modelName = match[1];
    const body = match[2];
    const mapMatch = body.match(/@@map\("([^"]+)"\)/);
    tables.push(mapMatch ? mapMatch[1] : modelName);
  }
  return tables;
}

describe('Security Block 6 - 100% RLS Coverage, AuditLog, Real Account Anonymization & Secure Exports', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. PostgreSQL RLS Coverage & Neon Safety + Transaction Helpers', () => {
    it('enables RLS and defines at least one policy for 100% of Prisma schema tables without CREATE/ALTER ROLE', () => {
      const schemaContent = fs.readFileSync(SCHEMA_PATH, 'utf8');
      const migrationSql = fs.readFileSync(MIGRATION_PATH, 'utf8');

      const allTables = parseSchemaTables(schemaContent);
      expect(allTables.length).toBeGreaterThanOrEqual(30);
      expect(allTables).toContain('audit_logs');
      expect(allTables).toContain('admin_data_exports');

      // Neon safety: nunca incluir CREATE ROLE / ALTER ROLE / FORCE ROW LEVEL SECURITY na migration
      expect(migrationSql).not.toMatch(/\bCREATE\s+ROLE\b/i);
      expect(migrationSql).not.toMatch(/\bALTER\s+ROLE\b/i);
      expect(migrationSql).not.toMatch(/\bFORCE\s+ROW\s+LEVEL\s+SECURITY\b/i);

      // Evita recursão infinita 42P17 entre orders e order_items via funções SECURITY DEFINER
      expect(migrationSql).toMatch(
        /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.rls_is_order_buyer\s*\(\s*p_order_id\s+TEXT\s*\)\s*RETURNS\s+BOOLEAN[\s\S]*?STABLE[\s\S]*?SECURITY\s+DEFINER[\s\S]*?SET\s+search_path\s*=\s*public/i
      );
      expect(migrationSql).toMatch(
        /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.rls_is_order_seller\s*\(\s*p_order_id\s+TEXT\s*\)\s*RETURNS\s+BOOLEAN[\s\S]*?STABLE[\s\S]*?SECURITY\s+DEFINER[\s\S]*?SET\s+search_path\s*=\s*public/i
      );

      const ordersPolicyMatch = migrationSql.match(
        /CREATE\s+POLICY\s+"orders_participant_or_admin"\s+ON\s+"orders"([\s\S]*?);/i
      );
      expect(ordersPolicyMatch).not.toBeNull();
      expect(ordersPolicyMatch![1]).toContain('public.rls_is_order_seller("id")');
      expect(ordersPolicyMatch![1]).not.toMatch(/FROM\s+"order_items"/i);

      for (const table of allTables) {
        const enableRegex = new RegExp(
          `ALTER\\s+TABLE\\s+"${table}"\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY\\s*;`,
          'i'
        );
        const policyRegex = new RegExp(
          `CREATE\\s+POLICY\\s+"[^"]+"\\s+ON\\s+"${table}"`,
          'i'
        );

        expect(
          enableRegex.test(migrationSql),
          `Missing ENABLE ROW LEVEL SECURITY for table "${table}"`
        ).toBe(true);
        expect(
          policyRegex.test(migrationSql),
          `Missing CREATE POLICY for table "${table}"`
        ).toBe(true);
      }
    });

    it('propagates set_config context inside prisma.$transaction in withRlsContext and withSystemRlsContext', async () => {
      const executeCalls: Array<{ sql: string; values: unknown[] }> = [];
      const mockTx = {
        $executeRaw: vi.fn().mockImplementation((strings: TemplateStringsArray, ...values: unknown[]) => {
          executeCalls.push({ sql: strings.join('?'), values });
          return Promise.resolve(1);
        }),
      };

      vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
        return (fn as (tx: unknown) => Promise<unknown>)(mockTx);
      }) as never);

      const userResult = await withRlsContext(
        { userId: 'user-rls-1', role: 'BUYER' },
        async () => 'ok-user'
      );
      expect(userResult).toBe('ok-user');
      expect(executeCalls).toHaveLength(3);
      expect(executeCalls[0].sql).toContain("set_config('app.current_user_id'");
      expect(executeCalls[0].values).toEqual(['user-rls-1']);
      expect(executeCalls[1].sql).toContain("set_config('app.current_user_role'");
      expect(executeCalls[1].values).toEqual(['BUYER']);
      expect(executeCalls[2].sql).toContain("set_config('app.rls_bypass', 'false', true)");

      executeCalls.length = 0;

      const sysResult = await withSystemRlsContext(async () => 'ok-system');
      expect(sysResult).toBe('ok-system');
      expect(executeCalls).toHaveLength(3);
      expect(executeCalls[2].sql).toContain("set_config('app.rls_bypass', 'true', true)");
    });
  });

  describe('2. AuditLog Redaction & Paginated Admin Access Control', () => {
    it('redacts passwords, tokens, OTP codes, pickupCodes, and account numbers before persisting to audit_logs', async () => {
      const createAuditMock = vi.fn().mockResolvedValue({ id: 'audit-1' });
      const mockTx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        auditLog: { create: createAuditMock },
      };

      vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
        return (fn as (tx: unknown) => Promise<unknown>)(mockTx);
      }) as never);

      await recordAuditEvent({
        actorId: 'user-1',
        actorRole: 'BUYER',
        action: 'LOGIN_FAILED',
        targetType: 'AuthSession',
        targetId: 'user-1',
        metadata: {
          password: 'SuperSecretPassword!99',
          token: 'eyJhbGciOiJIUzI1NiJ9.payload123456.signature123',
          pickupCode: 'HTE-123456',
          code: '987654',
          accountNumber: '000123456789',
          note: 'Pickup HTE-999888 with code 654321 and ?token=rawtok123',
          safeField: 'allowed-value',
        },
      });

      expect(createAuditMock).toHaveBeenCalledTimes(1);
      const savedData = createAuditMock.mock.calls[0][0].data;
      const serialized = JSON.stringify(savedData);

      expect(serialized).not.toContain('SuperSecretPassword!99');
      expect(serialized).not.toContain('payload123456');
      expect(serialized).not.toContain('HTE-123456');
      expect(serialized).not.toContain('HTE-999888');
      expect(serialized).not.toContain('987654');
      expect(serialized).not.toContain('654321');
      expect(serialized).not.toContain('000123456789');
      expect(serialized).not.toContain('rawtok123');
      expect(savedData.metadata.password).toBe('[REDACTED]');
      expect(savedData.metadata.token).toBe('[REDACTED]');
      expect(savedData.metadata.pickupCode).toBe('[REDACTED]');
      expect(savedData.metadata.code).toBe('[REDACTED]');
      expect(savedData.metadata.accountNumber).toBe('[REDACTED]');
      expect(savedData.metadata.safeField).toBe('allowed-value');
    });

    it('restricts GET /api/admin/audit-logs to ADMIN with aal2 and returns paginated logs via RLS', async () => {
      // 1. BUYER -> 403 FORBIDDEN
      mockAuthenticatedUser({
        id: 'buyer-1',
        supabaseUserId: 'supa-buyer-1',
        role: 'BUYER',
      });
      const buyerRes = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${makeFakeJwt('aal1')}`);
      expect(buyerRes.status).toBe(403);
      expect(buyerRes.body.code).toBe('FORBIDDEN');

      // 2. SELLER -> 403 FORBIDDEN
      mockAuthenticatedUser({
        id: 'seller-1',
        supabaseUserId: 'supa-seller-1',
        role: 'SELLER',
      });
      const sellerRes = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`);
      expect(sellerRes.status).toBe(403);
      expect(sellerRes.body.code).toBe('FORBIDDEN');

      // 3. ADMIN sem aal2 -> 403 MFA_VERIFICATION_REQUIRED
      mockAuthenticatedUser({
        id: 'admin-1',
        supabaseUserId: 'supa-admin-1',
        role: 'ADMIN',
        twoFactorEnabled: true,
      });
      const adminAal1Res = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${makeFakeJwt('aal1')}`);
      expect(adminAal1Res.status).toBe(403);
      expect(adminAal1Res.body.code).toBe('MFA_VERIFICATION_REQUIRED');

      // 4. ADMIN com aal2 -> 200 OK com paginação e limite máximo 50
      const findManyMock = vi.fn().mockResolvedValue([
        {
          id: 'log-1',
          actorId: 'admin-1',
          actorRole: 'ADMIN',
          action: 'USER_ROLE_CHANGED',
          targetType: 'User',
          targetId: 'buyer-1',
          ipHash: 'abc123',
          userAgent: 'Vitest',
          metadata: { previousRole: 'BUYER', nextRole: 'SELLER' },
          createdAt: new Date(),
          actor: { id: 'admin-1', name: 'Admin', email: 'admin@hteasy.test', role: 'ADMIN' },
        },
      ]);
      const countMock = vi.fn().mockResolvedValue(1);
      const executeRawMock = vi.fn().mockResolvedValue(1);

      vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
        return (fn as (tx: unknown) => Promise<unknown>)({
          $executeRaw: executeRawMock,
          auditLog: { findMany: findManyMock, count: countMock },
        });
      }) as never);

      const adminAal2Res = await request(app)
        .get('/api/admin/audit-logs?action=USER_ROLE_CHANGED&page=1&limit=999')
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`);

      expect(adminAal2Res.status).toBe(200);
      expect(adminAal2Res.body.logs).toHaveLength(1);
      expect(adminAal2Res.body.pagination.limit).toBe(50);
      expect(executeRawMock).toHaveBeenCalledTimes(3);
      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 50,
          where: expect.objectContaining({ action: 'USER_ROLE_CHANGED' }),
        })
      );
    });
  });

  describe('3. Real Account Deletion, Pending Financial Lock & Anonymization', () => {
    it('blocks account deletion with 409 ACCOUNT_DELETION_BLOCKED_PENDING_OBLIGATIONS when open withdrawals or paid orders exist', async () => {
      const userId = 'user-pending-1';
      vi.spyOn(supabaseLib, 'getSupabaseAdmin').mockReturnValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'supa-pending-1' } },
            error: null,
          }),
        },
      } as never);

      vi.spyOn(supabaseLib, 'createSupabaseAnonClient').mockReturnValue({
        auth: {
          signInWithPassword: vi.fn().mockResolvedValue({ data: { session: {} }, error: null }),
        },
      } as never);

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: userId,
        email: 'pending@hteasy.test',
        supabaseUserId: 'supa-pending-1',
        role: 'SELLER',
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: true,
      } as never);

      vi.spyOn(prisma.withdrawalRequest, 'count').mockResolvedValue(1);
      vi.spyOn(prisma.order, 'count').mockResolvedValue(0);
      vi.spyOn(prisma.escrowEntry, 'count').mockResolvedValue(0);

      const res = await request(app)
        .post('/api/profile/privacy/deactivate')
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`)
        .send({ password: 'ValidPassword123' });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('ACCOUNT_DELETION_BLOCKED_PENDING_OBLIGATIONS');
    });

    it('anonymizes User PII, purges personal records/KYC docs, disables products, and logs ACCOUNT_DELETED_ANONYMIZED without old PII', async () => {
      const userId = 'user-delete-1';
      const oldEmail = 'real.person@hteasy.test';
      const oldName = 'Jean Baptiste Real';

      vi.spyOn(supabaseLib, 'getSupabaseAdmin').mockReturnValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'supa-delete-1' } },
            error: null,
          }),
        },
      } as never);

      vi.spyOn(supabaseLib, 'createSupabaseAnonClient').mockReturnValue({
        auth: {
          signInWithPassword: vi.fn().mockResolvedValue({ data: { session: {} }, error: null }),
        },
      } as never);

      const revokeSpy = vi.spyOn(supabaseLib, 'revokeSupabaseSession').mockResolvedValue();
      const banSpy = vi.spyOn(supabaseLib, 'banSupabaseUser').mockResolvedValue();
      const cloudDeleteSpy = vi
        .spyOn(cloudinaryLib, 'deletePrivateDocumentFromCloudinary')
        .mockResolvedValue(true);

      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: userId,
        email: oldEmail,
        name: oldName,
        supabaseUserId: 'supa-delete-1',
        role: 'SELLER',
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: true,
      } as never);

      vi.spyOn(prisma.withdrawalRequest, 'count').mockResolvedValue(0);
      vi.spyOn(prisma.order, 'count').mockResolvedValue(0);
      vi.spyOn(prisma.escrowEntry, 'count').mockResolvedValue(0);

      const txSpies = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        privateDocument: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'doc-kyc-1',
              storageProvider: 'cloudinary',
              storageKey: 'hteasy-private/documents/kyc-1',
              mimeType: 'application/pdf',
            },
          ]),
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        user: { update: vi.fn().mockResolvedValue({}) },
        address: { deleteMany: vi.fn().mockResolvedValue({ count: 2 }) },
        cart: {
          findUnique: vi.fn().mockResolvedValue({ id: 'cart-1' }),
          delete: vi.fn().mockResolvedValue({}),
        },
        cartItem: { deleteMany: vi.fn().mockResolvedValue({ count: 3 }) },
        notification: { deleteMany: vi.fn().mockResolvedValue({ count: 4 }) },
        emailUnsubscribeToken: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
        sensitiveChangeRequest: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
        emailVerificationCode: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
        passwordResetToken: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
        sellerApplication: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
        payoutAccount: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        product: { updateMany: vi.fn().mockResolvedValue({ count: 5 }) },
        order: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
        auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-del-1' }) },
      };

      vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
        return (fn as (tx: unknown) => Promise<unknown>)(txSpies);
      }) as never);

      const res = await request(app)
        .post('/api/profile/privacy/deactivate')
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`)
        .send({ password: 'ValidPassword123' });

      expect(res.status).toBe(200);

      // Verifica anonimização completa de User
      expect(txSpies.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: userId },
          data: expect.objectContaining({
            name: 'Deleted User',
            email: `deleted-${userId}@deleted.hteasy.invalid`,
            phone: null,
            avatarUrl: null,
            taxAddress: null,
            passwordHash: null,
            documentNumberHash: null,
            isActive: false,
            marketingEmailsEnabled: false,
            deletedAt: expect.any(Date),
            anonymizedAt: expect.any(Date),
          }),
        })
      );

      // Verifica limpeza de dados descartáveis, KYC, sellerApplication, contas de saque e desativação de produtos
      expect(txSpies.address.deleteMany).toHaveBeenCalledWith({ where: { userId } });
      expect(txSpies.cartItem.deleteMany).toHaveBeenCalledWith({ where: { cartId: 'cart-1' } });
      expect(txSpies.cart.delete).toHaveBeenCalledWith({ where: { id: 'cart-1' } });
      expect(txSpies.sellerApplication.deleteMany).toHaveBeenCalledWith({ where: { userId } });
      expect(txSpies.privateDocument.deleteMany).toHaveBeenCalledWith({ where: { ownerId: userId } });
      expect(txSpies.payoutAccount.deleteMany).toHaveBeenCalled();
      expect(txSpies.product.updateMany).toHaveBeenCalledWith({
        where: { sellerId: userId },
        data: { active: false },
      });
      expect(txSpies.order.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            recipientName: ANONYMIZED_PLACEHOLDER,
            recipientPhone: ANONYMIZED_PLACEHOLDER,
            shippingAddress: ANONYMIZED_PLACEHOLDER,
          }),
        })
      );

      // Verifica limpeza best-effort no Cloudinary e revogação/ban no Supabase
      expect(cloudDeleteSpy).toHaveBeenCalledWith(
        'hteasy-private/documents/kyc-1',
        'application/pdf'
      );
      expect(revokeSpy).toHaveBeenCalled();
      expect(banSpy).toHaveBeenCalledWith('supa-delete-1');

      // Verifica AuditLog ACCOUNT_DELETED_ANONYMIZED sem vazar PII antiga
      expect(txSpies.auditLog.create).toHaveBeenCalledTimes(1);
      const auditPayload = txSpies.auditLog.create.mock.calls[0][0].data;
      expect(auditPayload.action).toBe('ACCOUNT_DELETED_ANONYMIZED');
      const serializedAudit = JSON.stringify(auditPayload);
      expect(serializedAudit).not.toContain(oldEmail);
      expect(serializedAudit).not.toContain(oldName);
    });
  });

  describe('4. Non-User Recipient Data Retention (90-day Purge)', () => {
    it('anonymizes recipient PII on orders completed more than 90 days ago while excluding recent/disputed orders', async () => {
      const now = new Date('2026-12-29T12:00:00.000Z');
      const expectedCutoff = new Date(
        now.getTime() - DATA_RETENTION_POLICIES.NON_USER_RECIPIENT_DATA_DAYS * 24 * 60 * 60 * 1000
      );

      const orderUpdateMany = vi.fn().mockResolvedValue({ count: 3 });
      vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
        return (fn as (tx: unknown) => Promise<unknown>)({
          $executeRaw: vi.fn().mockResolvedValue(1),
          order: { updateMany: orderUpdateMany },
        });
      }) as never);

      const result = await purgeExpiredRecipientData(now);

      expect(result.anonymizedOrderCount).toBe(3);
      expect(result.cutoffDate.toISOString()).toBe(expectedCutoff.toISOString());
      expect(orderUpdateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: { in: ['DELIVERED', 'CANCELLED'] },
            updatedAt: { lte: expectedCutoff },
            OR: [
              { refundRequest: null },
              { refundRequest: { status: { not: 'PENDING_ADMIN' } } },
            ],
          }),
          data: {
            recipientName: ANONYMIZED_PLACEHOLDER,
            recipientPhone: ANONYMIZED_PLACEHOLDER,
            recipientNote: null,
            shippingAddress: ANONYMIZED_PLACEHOLDER,
          },
        })
      );
    });
  });

  describe('5. Secure Data Exports (User Self-Export & Single-Use Admin Exports with CSV Injection Protection)', () => {
    it('exports own user data on GET /api/profile/export with Cache-Control: no-store, no secrets, and USER_DATA_EXPORTED audit log', async () => {
      const userId = 'buyer-export-1';
      mockAuthenticatedUser({
        id: userId,
        supabaseUserId: 'supa-export-1',
        role: 'BUYER',
      });

      const auditCreateSpy = vi.fn().mockResolvedValue({ id: 'audit-exp-1' });
      vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
        return (fn as (tx: unknown) => Promise<unknown>)({
          $executeRaw: vi.fn().mockResolvedValue(1),
          user: {
            findUnique: vi.fn().mockResolvedValue({
              id: userId,
              name: 'Marie Export',
              email: 'marie@hteasy.test',
              role: 'BUYER',
              marketingEmailsEnabled: false,
              cookieAnalytics: true,
              cookieMarketing: false,
              createdAt: new Date(),
            }),
          },
          address: { findMany: vi.fn().mockResolvedValue([]) },
          order: { findMany: vi.fn().mockResolvedValue([]) },
          product: { findMany: vi.fn().mockResolvedValue([]) },
          review: { findMany: vi.fn().mockResolvedValue([{ id: 'rev-1', rating: 5, comment: 'Bon!' }]) },
          privateDocument: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: 'pdoc-1',
                purpose: 'KYC_ID',
                mimeType: 'application/pdf',
                sizeBytes: 2048,
                scanStatus: 'CLEAN',
                createdAt: new Date(),
              },
            ]),
          },
          auditLog: { create: auditCreateSpy },
        });
      }) as never);

      const res = await request(app)
        .get('/api/profile/export')
        .set('Authorization', `Bearer ${makeFakeJwt('aal1')}`);

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.report.privacy.marketingEmailsEnabled).toBe(false);
      expect(res.body.report.reviews).toHaveLength(1);
      expect(res.body.report.privateDocuments).toHaveLength(1);
      expect(res.body.report.privateDocuments[0].storageKey).toBeUndefined();
      expect(res.body.report.privateDocuments[0].sha256).toBeUndefined();
      expect(res.body.report.account.passwordHash).toBeUndefined();
      expect(res.body.report.account.documentNumberHash).toBeUndefined();

      expect(auditCreateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'USER_DATA_EXPORTED',
            actorId: userId,
          }),
        })
      );
    });

    it('enforces ADMIN+aal2, 5-minute single-use token, rejects invalid/expired/reused links, and neutralizes CSV Injection', async () => {
      // Unidade direta da proteção contra CSV Injection
      expect(escapeCsvCell('=CMD|\'/C calc\'!A0')).toBe("'=CMD|'/C calc'!A0");
      expect(escapeCsvCell('+SUM(1,2)')).toBe('"\'+SUM(1,2)"');
      expect(escapeCsvCell('-2+3')).toBe("'-2+3");
      expect(escapeCsvCell('@HYPERLINK("http://evil.test")')).toBe(
        '"\'@HYPERLINK(""http://evil.test"")"'
      );
      const csvSample = serializeRowsToCsv(['label'], [{ label: '=1+1' }]);
      expect(csvSample).toBe("label\r\n'=1+1");

      // Fluxo HTTP completo com estado em memória para testar uso único, expiração e CSV
      const adminId = 'admin-exp-1';
      mockAuthenticatedUser({
        id: adminId,
        supabaseUserId: 'supa-admin-exp-1',
        role: 'ADMIN',
        twoFactorEnabled: true,
      });

      // 1. ADMIN aal1 é bloqueado
      const aal1Res = await request(app)
        .post('/api/admin/exports')
        .set('Authorization', `Bearer ${makeFakeJwt('aal1')}`)
        .send({ scope: 'WITHDRAWALS_SUMMARY', format: 'CSV' });
      expect(aal1Res.status).toBe(403);
      expect(aal1Res.body.code).toBe('MFA_VERIFICATION_REQUIRED');

      let storedExport: {
        id: string;
        requestedById: string;
        scope: 'ORDERS_SUMMARY' | 'WITHDRAWALS_SUMMARY' | 'AUDIT_LOGS';
        format: 'JSON' | 'CSV';
        tokenHash: string;
        recordCount: number;
        expiresAt: Date;
        downloadedAt: Date | null;
        createdAt: Date;
      } | null = null;
      const auditCreateSpy = vi.fn().mockResolvedValue({ id: 'audit-admin-exp-1' });

      vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
        return (fn as (tx: unknown) => Promise<unknown>)({
          $executeRaw: vi.fn().mockResolvedValue(1),
          adminDataExport: {
            create: vi.fn().mockImplementation(({ data }) => {
              storedExport = {
                id: 'exp-uuid-1',
                requestedById: data.requestedById,
                scope: data.scope,
                format: data.format,
                tokenHash: data.tokenHash,
                recordCount: 0,
                expiresAt: data.expiresAt,
                downloadedAt: null,
                createdAt: new Date(),
              };
              return Promise.resolve({ ...storedExport });
            }),
            findUnique: vi.fn().mockImplementation(({ where }) => {
              if (storedExport && storedExport.id === where.id) {
                return Promise.resolve({ ...storedExport });
              }
              return Promise.resolve(null);
            }),
            updateMany: vi.fn().mockImplementation(({ where, data }) => {
              if (
                storedExport &&
                storedExport.id === where.id &&
                storedExport.downloadedAt === null &&
                storedExport.expiresAt > new Date()
              ) {
                storedExport.downloadedAt = data.downloadedAt;
                return Promise.resolve({ count: 1 });
              }
              return Promise.resolve({ count: 0 });
            }),
            update: vi.fn().mockImplementation(({ data }) => {
              if (storedExport) {
                storedExport.recordCount = data.recordCount;
              }
              return Promise.resolve(storedExport);
            }),
          },
          withdrawalRequest: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: 'wd-1',
                sellerId: 'seller-1',
                channel: 'MONCASH',
                amountCents: 2500,
                currency: 'USD',
                status: 'COMPLETED',
                reviewedAt: new Date('2026-12-28T10:00:00.000Z'),
                processedAt: new Date('2026-12-28T11:00:00.000Z'),
                createdAt: new Date('2026-12-28T09:00:00.000Z'),
                payoutAccount: {
                  accountLast4: '4321',
                  accountLabel: '=CMD|"/C calc"!A0',
                },
              },
            ]),
          },
          auditLog: { create: auditCreateSpy },
        });
      }) as never);

      // 2. Cria exportação CSV válida por 300s
      const createRes = await request(app)
        .post('/api/admin/exports')
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`)
        .send({ scope: 'WITHDRAWALS_SUMMARY', format: 'CSV' });

      expect(createRes.status).toBe(201);
      expect(createRes.body.export.expiresInSeconds).toBe(300);
      expect(typeof createRes.body.downloadToken).toBe('string');
      expect(storedExport).not.toBeNull();
      expect(storedExport!.tokenHash).toBe(
        crypto.createHash('sha256').update(createRes.body.downloadToken).digest('hex')
      );
      expect(auditCreateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'ADMIN_DATA_EXPORTED' }),
        })
      );

      // 3. Token inválido -> 403 INVALID_EXPORT_TOKEN
      const wrongTokRes = await request(app)
        .get('/api/admin/exports/exp-uuid-1/download?token=00000000000000000000000000000000')
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`);
      expect(wrongTokRes.status).toBe(403);
      expect(wrongTokRes.body.code).toBe('INVALID_EXPORT_TOKEN');

      // 4. Primeiro download com token válido -> 200 CSV com fórmula neutralizada e cabeçalhos seguros
      const dlRes = await request(app)
        .get(
          `/api/admin/exports/exp-uuid-1/download?token=${encodeURIComponent(createRes.body.downloadToken)}`
        )
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`);

      expect(dlRes.status).toBe(200);
      expect(dlRes.headers['cache-control']).toBe('no-store');
      expect(dlRes.headers['x-content-type-options']).toBe('nosniff');
      expect(dlRes.headers['content-disposition']).toContain('attachment');
      expect(dlRes.text).toContain(`"'=CMD|""/C calc""!A0"`);
      expect(dlRes.text).not.toContain(',=CMD|');

      // 5. Segundo download do mesmo link (uso único) -> 403 EXPORT_ALREADY_USED
      const secondDlRes = await request(app)
        .get(
          `/api/admin/exports/exp-uuid-1/download?token=${encodeURIComponent(createRes.body.downloadToken)}`
        )
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`);
      expect(secondDlRes.status).toBe(403);
      expect(secondDlRes.body.code).toBe('EXPORT_ALREADY_USED');

      // 6. Link expirado -> 403 EXPORT_LINK_EXPIRED
      storedExport!.downloadedAt = null;
      storedExport!.expiresAt = new Date(Date.now() - 10_000);
      const expiredRes = await request(app)
        .get(
          `/api/admin/exports/exp-uuid-1/download?token=${encodeURIComponent(createRes.body.downloadToken)}`
        )
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`);
      expect(expiredRes.status).toBe(403);
      expect(expiredRes.body.code).toBe('EXPORT_LINK_EXPIRED');
    });
  });
});
