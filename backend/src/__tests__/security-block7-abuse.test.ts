import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import * as supabaseLib from '../lib/supabase';
import { escrowService } from '../services/escrow.service';
import { notificationService } from '../services/notification.service';
import * as mailerLib from '../lib/mailer';
import {
  CURRENT_PRIVACY_POLICY_VERSION,
  CURRENT_TERMS_VERSION,
} from '../services/auth.service';

const BLOCK7_MIGRATION_PATH = path.resolve(
  __dirname,
  '../../prisma/migrations/20261229180000_add_legal_acceptance_and_adult_confirmation/migration.sql'
);

function makeFakeJwt(sub = 'supa-user', aal: 'aal1' | 'aal2' = 'aal2'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
    'base64url'
  );
  const payload = Buffer.from(
    JSON.stringify({ sub, aal, exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  return `${header}.${payload}.fakesig`;
}

function mockAuthenticatedUser(user: {
  id: string;
  supabaseUserId: string;
  role: 'BUYER' | 'SELLER' | 'ADMIN';
  isActive?: boolean;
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
    isActive: user.isActive ?? true,
    emailVerified: user.emailVerified ?? true,
    twoFactorEnabled: user.twoFactorEnabled ?? false,
  } as never);
}

describe('Security Block 7 - Consolidated Abuse Test Suite, Hardening & Legal Compliance', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. blocks deactivated/banned user (isActive: false) using an old valid token with 401', async () => {
    mockAuthenticatedUser({
      id: 'user-banned-1',
      supabaseUserId: 'supa-banned-1',
      role: 'BUYER',
      isActive: false,
    });

    const token = makeFakeJwt('supa-banned-1', 'aal1');

    const [profileRes, ordersRes] = await Promise.all([
      request(app)
        .get('/api/profile')
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get('/api/orders')
        .set('Authorization', `Bearer ${token}`),
    ]);

    expect([401, 403]).toContain(profileRes.status);
    expect(profileRes.body.code).toBe('INVALID_TOKEN');
    expect([401, 403]).toContain(ordersRes.status);
    expect(ordersRes.body.code).toBe('INVALID_TOKEN');
  });

  it('2. prevents overselling on simultaneous Promise.all checkout of the last stock unit (zero negative stock)', async () => {
    const tokenA = makeFakeJwt('supa-buyer-a', 'aal1');
    const tokenB = makeFakeJwt('supa-buyer-b', 'aal1');

    const usersByToken: Record<
      string,
      { id: string; supabaseUserId: string; role: 'BUYER' }
    > = {
      [tokenA]: { id: 'buyer-a', supabaseUserId: 'supa-buyer-a', role: 'BUYER' },
      [tokenB]: { id: 'buyer-b', supabaseUserId: 'supa-buyer-b', role: 'BUYER' },
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdmin').mockReturnValue({
      auth: {
        getUser: vi.fn().mockImplementation((jwt: string) => {
          const matched = usersByToken[jwt];
          return Promise.resolve({
            data: { user: matched ? { id: matched.supabaseUserId } : null },
            error: matched ? null : new Error('Invalid'),
          });
        }),
      },
    } as never);

    vi.spyOn(prisma.user, 'findUnique').mockImplementation((async (args: {
      where?: { supabaseUserId?: string };
    }) => {
      const supaId = args.where?.supabaseUserId;
      const found = Object.values(usersByToken).find(
        (u) => u.supabaseUserId === supaId
      );
      if (!found) return null;
      return {
        ...found,
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: false,
      };
    }) as never);

    // Simula banco atômico com exatamente 1 unidade em estoque
    let remainingStock = 1;
    let createdOrdersCount = 0;

    vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
      const tx = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            name: 'Buyer Test',
            phone: '+50931000000',
            preferredPaymentProvider: 'MONCASH',
          }),
        },
        cart: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'cart-1',
            items: [
              {
                id: 'ci-1',
                productId: 'prod-last-unit',
                quantity: 1,
                product: {
                  id: 'prod-last-unit',
                  title: 'Solar Kit Haiti',
                  priceCents: 4500,
                  stock: remainingStock,
                  active: true,
                  seller: {
                    id: 'seller-1',
                    name: 'Boutik Solèy',
                    phone: '+50937000000',
                    addresses: [],
                  },
                },
              },
            ],
          }),
        },
        order: {
          count: vi.fn().mockResolvedValue(1),
          create: vi.fn().mockImplementation(async () => {
            createdOrdersCount += 1;
            return {
              id: `order-created-${createdOrdersCount}`,
              status: 'PENDING',
              totalCents: 5000,
              items: [],
              payment: { id: 'pay-1', status: 'PENDING' },
              shipment: { id: 'ship-1', status: 'PREPARING' },
            };
          }),
        },
        product: {
          updateMany: vi
            .fn()
            .mockImplementation(
              async (args: {
                where: { stock?: { gte?: number } };
                data: { stock?: { decrement?: number } };
              }) => {
                const required = args.where?.stock?.gte ?? 1;
                const decrement = args.data?.stock?.decrement ?? required;
                if (remainingStock >= required) {
                  remainingStock -= decrement;
                  return { count: 1 };
                }
                return { count: 0 };
              }
            ),
        },
        cartItem: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      };

      return (fn as (t: typeof tx) => Promise<unknown>)(tx);
    }) as never);

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          fulfillmentType: 'DELIVERY',
          shippingAddress: 'Rue Lamarre 42, Petion-Ville, Haiti',
          paymentProvider: 'MONCASH',
          paymentCurrency: 'HTG',
        }),
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          fulfillmentType: 'DELIVERY',
          shippingAddress: 'Delmas 33, Port-au-Prince, Haiti',
          paymentProvider: 'MONCASH',
          paymentCurrency: 'HTG',
        }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    const failed = resA.status === 400 ? resA : resB;
    expect(failed.body.code).toBe('INSUFFICIENT_STOCK');
    expect(remainingStock).toBe(0);
    expect(createdOrdersCount).toBe(1);
  });

  it('3. blocks duplicate refund requests for the same order without double-refunding', async () => {
    const buyerId = 'buyer-refund-1';
    const orderId = '11111111-1111-4111-8111-111111111111';
    mockAuthenticatedUser({
      id: buyerId,
      supabaseUserId: 'supa-refund-1',
      role: 'BUYER',
    });

    vi.spyOn(escrowService, 'reverseOrderEscrowForRefund').mockResolvedValue(
      undefined as never
    );
    vi.spyOn(notificationService, 'createAndDispatch').mockResolvedValue(
      undefined as never
    );

    let paymentStatus: 'SUCCEEDED' | 'REFUNDED' = 'SUCCEEDED';
    let existingRefund: { id: string } | null = null;
    let refundCreateCalls = 0;

    vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
      const tx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        auditLog: { create: vi.fn().mockResolvedValue({ id: 'aud-1' }) },
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: orderId,
            buyerId,
            status: 'PAID',
            fulfillmentType: 'DELIVERY',
            pickedUpAt: null,
            payment: {
              id: 'pay-refund-1',
              status: paymentStatus,
              amountCents: 3500,
              provider: 'STRIPE',
              currency: 'USD',
              chargedAmountCents: 3500,
            },
            shipment: {
              status: 'PREPARING',
              shippedAt: null,
              deliveredAt: null,
            },
            items: [{ productId: 'prod-1', quantity: 1 }],
            refundRequest: existingRefund,
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        payment: {
          updateMany: vi.fn().mockImplementation(async () => {
            if (paymentStatus === 'SUCCEEDED') {
              paymentStatus = 'REFUNDED';
              return { count: 1 };
            }
            return { count: 0 };
          }),
        },
        refundRequest: {
          create: vi.fn().mockImplementation(async () => {
            refundCreateCalls += 1;
            existingRefund = { id: `ref-${refundCreateCalls}` };
            return {
              id: existingRefund.id,
              orderId,
              paymentId: 'pay-refund-1',
              requestedById: buyerId,
              status: 'AUTO_APPROVED',
              autoApproved: true,
              amountCents: 3500,
              reason: 'Cancelamento antes do envio',
            };
          }),
        },
        product: {
          update: vi.fn().mockResolvedValue({ id: 'prod-1' }),
        },
      };
      return (fn as (t: typeof tx) => Promise<unknown>)(tx);
    }) as never);

    const token = makeFakeJwt('supa-refund-1', 'aal1');
    const firstRes = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${token}`)
      .send({ orderId, reason: 'Cancelamento antes do envio' });

    const secondRes = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${token}`)
      .send({ orderId, reason: 'Tentativa duplicada de reembolso' });

    expect(firstRes.status).toBe(201);
    expect(firstRes.body.autoRefunded).toBe(true);
    expect(secondRes.status).toBe(409);
    expect(secondRes.body.code).toBe('REFUND_ALREADY_REQUESTED');
    expect(refundCreateCalls).toBe(1);
    expect(paymentStatus).toBe('REFUNDED');
  });

  it('4. rejects self-verification and role self-promotion on PATCH /api/profile and PATCH /api/profile/security', async () => {
    mockAuthenticatedUser({
      id: 'buyer-escalate-1',
      supabaseUserId: 'supa-escalate-1',
      role: 'BUYER',
      emailVerified: false,
      twoFactorEnabled: false,
    });

    const updateSpy = vi.spyOn(prisma.user, 'update');
    const token = makeFakeJwt('supa-escalate-1', 'aal1');

    const profileRes = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Attacker',
        role: 'ADMIN',
        emailVerified: true,
        twoFactorEnabled: true,
      });

    expect(profileRes.status).toBe(400);
    expect(profileRes.body.code).toBe('VALIDATION_ERROR');

    const securityRes = await request(app)
      .patch('/api/profile/security')
      .set('Authorization', `Bearer ${token}`)
      .send({
        role: 'ADMIN',
        emailVerified: true,
        twoFactorEnabled: true,
      });

    expect(securityRes.status).toBe(400);
    expect(securityRes.body.code).toBe('VALIDATION_ERROR');
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('5. blocks IDOR when User A attempts to read/modify User B order, address, or private KYC document', async () => {
    const userA = 'user-a-1111-4111-8111-111111111111';
    const userB = 'user-b-2222-4222-8222-222222222222';
    const orderIdB = '33333333-3333-4333-8333-333333333333';
    const addrIdB = '44444444-4444-4444-8444-444444444444';
    const docIdB = '55555555-5555-4555-8555-555555555555';

    mockAuthenticatedUser({
      id: userA,
      supabaseUserId: 'supa-user-a',
      role: 'BUYER',
    });

    vi.spyOn(prisma.order, 'findUnique').mockResolvedValue({
      id: orderIdB,
      buyerId: userB,
      status: 'PAID',
      items: [],
    } as never);

    const addressesDb = [
      { id: addrIdB, userId: userB, label: 'Kay User B', isDefault: true },
    ];
    const docRecordB = {
      id: docIdB,
      ownerId: userB,
      purpose: 'KYC_ID',
      storageProvider: 'local_private',
      storageKey: 'private-secret.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      scanStatus: 'CLEAN',
    };
    vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
      const tx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        address: {
          findFirst: vi
            .fn()
            .mockImplementation(
              async (args: { where: { id?: string; userId?: string } }) =>
                addressesDb.find(
                  (a) =>
                    (!args.where.id || a.id === args.where.id) &&
                    (!args.where.userId || a.userId === args.where.userId)
                ) ?? null
            ),
          update: vi.fn(),
          updateMany: vi.fn(),
          delete: vi.fn(),
        },
        privateDocument: {
          findUnique: vi.fn().mockResolvedValue(docRecordB),
        },
      };
      return (fn as (t: typeof tx) => Promise<unknown>)(tx);
    }) as never);

    const tokenA = makeFakeJwt('supa-user-a', 'aal1');

    const orderRes = await request(app)
      .get(`/api/orders/${orderIdB}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect([403, 404]).toContain(orderRes.status);

    const addrPatchRes = await request(app)
      .patch(`/api/profile/addresses/${addrIdB}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ label: 'Hacked Address' });
    expect([403, 404]).toContain(addrPatchRes.status);

    const addrDeleteRes = await request(app)
      .delete(`/api/profile/addresses/${addrIdB}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect([403, 404]).toContain(addrDeleteRes.status);

    const docRes = await request(app)
      .get(`/api/uploads/private-document/${docIdB}/signed-url`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(docRes.status).toBe(403);
    expect(docRes.body.code).toBe('FORBIDDEN');
  });

  it('6. rejects disguised SVG and binary executable uploaded as .jpg with Content-Type image/jpeg (400 INVALID_FILE_TYPE)', async () => {
    mockAuthenticatedUser({
      id: 'user-upload-abuse',
      supabaseUserId: 'supa-upload-abuse',
      role: 'BUYER',
    });

    const token = makeFakeJwt('supa-upload-abuse', 'aal1');

    const svgPayload = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>',
      'utf8'
    );
    const svgRes = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', svgPayload, {
        filename: 'xss-photo.jpg',
        contentType: 'image/jpeg',
      });

    expect(svgRes.status).toBe(400);
    expect(svgRes.body.code).toBe('INVALID_FILE_TYPE');

    const peExecutablePayload = Buffer.from([
      0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00,
    ]);
    const exeRes = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', peExecutablePayload, {
        filename: 'trojan.jpg',
        contentType: 'image/jpeg',
      });

    expect(exeRes.status).toBe(400);
    expect(exeRes.body.code).toBe('INVALID_FILE_TYPE');
  });

  it('7. enforces legal acceptance + 18+ confirmation on registration, persists metadata, and records TERMS_ACCEPTED audit log', async () => {
    // Missing acceptTerms / isAdultConfirmed -> rejected 400
    const missingTermsRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Jean Legal',
        email: 'jean.legal@hteasy.test',
        password: 'StrongPassword123',
        acceptTerms: false,
        isAdultConfirmed: true,
      });
    expect(missingTermsRes.status).toBe(400);

    const minorRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Jean Minor',
        email: 'jean.minor@hteasy.test',
        password: 'StrongPassword123',
        acceptTerms: true,
        isAdultConfirmed: false,
      });
    expect(minorRes.status).toBe(400);

    // Valid legal consent -> persists fields + records TERMS_ACCEPTED audit event
    vi.spyOn(prisma.user, 'findFirst').mockResolvedValue(null);
    vi.spyOn(supabaseLib, 'getSupabaseAdmin').mockReturnValue({
      auth: {
        admin: {
          createUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'supa-legal-1' } },
            error: null,
          }),
          deleteUser: vi.fn().mockResolvedValue({ error: null }),
        },
      },
    } as never);
    vi.spyOn(supabaseLib, 'createSupabaseAnonClient').mockReturnValue({
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: {
            session: {
              access_token: makeFakeJwt('supa-legal-1', 'aal1'),
              refresh_token: 'refresh-legal-1',
            },
          },
          error: null,
        }),
      },
    } as never);

    let capturedCreateData: Record<string, unknown> | null = null;
    vi.spyOn(prisma.user, 'create').mockImplementation((async (args: {
      data: Record<string, unknown>;
    }) => {
      capturedCreateData = args.data;
      return {
        id: 'user-legal-1',
        name: args.data.name,
        email: args.data.email,
        role: 'BUYER',
        termsAcceptedAt: args.data.termsAcceptedAt,
        termsVersion: args.data.termsVersion,
        privacyPolicyVersion: args.data.privacyPolicyVersion,
        isAdultConfirmed: args.data.isAdultConfirmed,
        createdAt: new Date(),
      };
    }) as never);

    const auditEvents: Array<Record<string, unknown>> = [];
    vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
      const tx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        auditLog: {
          create: vi.fn().mockImplementation(async (args: { data: Record<string, unknown> }) => {
            auditEvents.push(args.data);
            return { id: 'audit-legal-1', ...args.data };
          }),
        },
        emailVerificationCode: {
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          create: vi.fn().mockResolvedValue({ id: 'evc-1' }),
        },
      };
      return (fn as (t: typeof tx) => Promise<unknown>)(tx);
    }) as never);

    vi.spyOn(mailerLib, 'sendEmailVerificationCode').mockResolvedValue({
      delivered: false,
      previewCode: '123456',
    });

    const okRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Jean Legal',
        email: 'jean.legal@hteasy.test',
        password: 'StrongPassword123',
        acceptTerms: true,
        isAdultConfirmed: true,
      });

    expect(okRes.status).toBe(201);
    expect(capturedCreateData).not.toBeNull();
    expect(capturedCreateData!.termsAcceptedAt).toBeInstanceOf(Date);
    expect(capturedCreateData!.termsVersion).toBe(CURRENT_TERMS_VERSION);
    expect(capturedCreateData!.privacyPolicyVersion).toBe(
      CURRENT_PRIVACY_POLICY_VERSION
    );
    expect(capturedCreateData!.isAdultConfirmed).toBe(true);

    expect(
      auditEvents.some(
        (ev) => ev.action === 'TERMS_ACCEPTED' && ev.targetId === 'user-legal-1'
      )
    ).toBe(true);
  });

  it('8. sets hardened security headers on API responses and keeps Block 7 migration Neon-safe', async () => {
    const res = await request(app).get('/api/unknown-route-for-headers');
    expect(res.status).toBe(404);
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).toContain(
      "frame-ancestors 'none'"
    );

    const migrationSql = fs.readFileSync(BLOCK7_MIGRATION_PATH, 'utf8');
    expect(migrationSql).not.toMatch(/\bCREATE\s+ROLE\b/i);
    expect(migrationSql).not.toMatch(/\bALTER\s+ROLE\b/i);
    expect(migrationSql).toContain('TERMS_ACCEPTED');
    expect(migrationSql).toContain('terms_accepted_at');
    expect(migrationSql).toContain('is_adult_confirmed');
  });
});
