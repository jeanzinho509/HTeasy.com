import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import * as supabaseLib from '../lib/supabase';
import { notificationService } from '../services/notification.service';

function makeFakeJwt(sub = 'supa-admin-1', aal: 'aal1' | 'aal2' = 'aal2'): string {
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

describe('Production Regression - Admin Panel RLS/Orders Fix & MonCash Payout Account Flow', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns real overview counts, users, and valid orders query (payment/shipment on Order, not Product) under ADMIN RLS context', async () => {
    const adminId = 'admin-prod-1111-4111-8111-111111111111';
    mockAuthenticatedUser({
      id: adminId,
      supabaseUserId: 'supa-admin-prod-1',
      role: 'ADMIN',
    });

    const rlsConfigs: Array<{ key: string; value: unknown }> = [];
    let capturedOrderFindManyArgs: Record<string, unknown> | null = null;

    vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
      const tx = {
        $executeRaw: vi
          .fn()
          .mockImplementation((strings: TemplateStringsArray, value?: unknown) => {
            const sql = strings.join('?');
            if (sql.includes('app.current_user_id')) {
              rlsConfigs.push({ key: 'app.current_user_id', value });
            } else if (sql.includes('app.current_user_role')) {
              rlsConfigs.push({ key: 'app.current_user_role', value });
            }
            return Promise.resolve(1);
          }),
        user: {
          count: vi
            .fn()
            .mockImplementation(async (args?: { where?: { role?: string } }) =>
              args?.where?.role === 'SELLER' ? 3 : 12
            ),
          findMany: vi.fn().mockResolvedValue([
            {
              id: adminId,
              name: 'Jean Admin',
              email: 'admin@hteasy.com',
              role: 'ADMIN',
              createdAt: new Date('2026-12-01T00:00:00.000Z'),
              _count: { products: 2, orders: 1 },
            },
          ]),
        },
        product: {
          count: vi.fn().mockResolvedValue(28),
        },
        category: {
          count: vi.fn().mockResolvedValue(7),
        },
        order: {
          count: vi.fn().mockResolvedValue(15),
          aggregate: vi.fn().mockResolvedValue({
            _sum: { totalCents: 125000, platformFeeCents: 12500 },
          }),
          findMany: vi.fn().mockImplementation(async (args: Record<string, unknown>) => {
            capturedOrderFindManyArgs = args;
            return [
              {
                id: 'order-admin-1',
                status: 'PAID',
                totalCents: 4500,
                shippingAddress: 'Petion-Ville, Haiti',
                createdAt: new Date('2026-12-20T00:00:00.000Z'),
                buyer: { id: 'buyer-1', name: 'Marie', email: 'marie@hteasy.test' },
                payment: { id: 'pay-1', status: 'SUCCEEDED', provider: 'MONCASH' },
                shipment: { id: 'ship-1', status: 'PREPARING' },
                items: [
                  {
                    id: 'oi-1',
                    quantity: 1,
                    unitPriceCents: 4500,
                    product: {
                      id: 'prod-1',
                      title: 'Kit Solèy',
                      slug: 'kit-soley',
                      seller: { id: 'seller-1', name: 'Boutik Ayiti' },
                    },
                  },
                ],
              },
            ];
          }),
        },
      };
      return (fn as (t: typeof tx) => Promise<unknown>)(tx);
    }) as never);

    const token = makeFakeJwt('supa-admin-prod-1', 'aal2');

    const [overviewRes, usersRes, ordersRes] = await Promise.all([
      request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get('/api/admin/orders')
        .set('Authorization', `Bearer ${token}`),
    ]);

    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.overview).toMatchObject({
      totalUsers: 12,
      totalSellers: 3,
      totalProducts: 28,
      totalCategories: 7,
      totalOrders: 15,
      totalRevenueCents: 125000,
      totalPlatformFeesCents: 12500,
    });

    expect(usersRes.status).toBe(200);
    expect(usersRes.body.users).toHaveLength(1);

    expect(ordersRes.status).toBe(200);
    expect(ordersRes.body.orders).toHaveLength(1);

    // Garante que payment e shipment estão em Order.include e NÃO em Product.select
    const includeObj = (capturedOrderFindManyArgs as {
      include?: {
        payment?: boolean;
        shipment?: boolean;
        items?: { include?: { product?: { select?: Record<string, unknown> } } };
      };
    } | null)?.include;
    expect(includeObj?.payment).toBe(true);
    expect(includeObj?.shipment).toBe(true);
    expect(includeObj?.items?.include?.product?.select).not.toHaveProperty('payment');
    expect(includeObj?.items?.include?.product?.select).not.toHaveProperty('shipment');

    // Garante propagação de contexto RLS ADMIN em todas as 3 chamadas
    expect(
      rlsConfigs.filter(
        (c) => c.key === 'app.current_user_role' && c.value === 'ADMIN'
      ).length
    ).toBeGreaterThanOrEqual(3);
    expect(
      rlsConfigs.filter(
        (c) => c.key === 'app.current_user_id' && c.value === adminId
      ).length
    ).toBeGreaterThanOrEqual(3);
  });

  it('creates a MONCASH payout account for ADMIN under RLS, encrypts details, applies 48h lock, and returns it in GET /api/seller/wallet', async () => {
    const adminId = 'admin-wallet-2222-4222-8222-222222222222';
    mockAuthenticatedUser({
      id: adminId,
      supabaseUserId: 'supa-admin-wallet-2',
      role: 'ADMIN',
    });

    vi.spyOn(supabaseLib, 'createSupabaseAnonClient').mockReturnValue({
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      },
    } as never);
    vi.spyOn(notificationService, 'createAndDispatch').mockResolvedValue(
      undefined as never
    );

    const savedAccounts: Array<Record<string, unknown>> = [];
    let storedLockUntil: Date | null = null;
    let encryptedStoredValue = '';
    const rlsRolesSeen: unknown[] = [];

    vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
      const tx = {
        $executeRaw: vi
          .fn()
          .mockImplementation((strings: TemplateStringsArray, value?: unknown) => {
            if (strings.join('?').includes('app.current_user_role')) {
              rlsRolesSeen.push(value);
            }
            return Promise.resolve(1);
          }),
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: adminId,
            email: 'admin@hteasy.com',
            name: 'Jean Admin',
            role: 'ADMIN',
            sellerStatus: 'NONE',
            documentNumberHash: null,
            twoFactorEnabled: true,
            withdrawalLockedUntil: storedLockUntil,
          }),
          update: vi.fn().mockImplementation(async (args: { data: { withdrawalLockedUntil?: Date } }) => {
            storedLockUntil = args.data.withdrawalLockedUntil ?? null;
            return { id: adminId };
          }),
        },
        escrowEntry: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        sellerWallet: {
          upsert: vi.fn().mockResolvedValue({
            userId: adminId,
            currency: 'USD',
            heldCents: 0,
            availableCents: 5000,
            totalWithdrawnCents: 0,
          }),
        },
        payoutAccount: {
          count: vi.fn().mockImplementation(async () => savedAccounts.length),
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          create: vi.fn().mockImplementation(async (args: { data: Record<string, unknown> }) => {
            encryptedStoredValue = String(args.data.encryptedDetails || '');
            const created = {
              id: 'acct-moncash-001',
              channel: args.data.channel,
              accountLabel: args.data.accountLabel,
              accountHolderName: args.data.accountHolderName,
              accountLast4: args.data.accountLast4,
              isDefault: args.data.isDefault,
              isActive: true,
              createdAt: new Date('2026-12-29T18:00:00.000Z'),
              updatedAt: new Date('2026-12-29T18:00:00.000Z'),
            };
            savedAccounts.push(created);
            return created;
          }),
          findMany: vi.fn().mockImplementation(async () => savedAccounts),
        },
        withdrawalRequest: {
          aggregate: vi.fn().mockResolvedValue({ _sum: { amountCents: 0 } }),
        },
      };
      return (fn as (t: typeof tx) => Promise<unknown>)(tx);
    }) as never);

    const token = makeFakeJwt('supa-admin-wallet-2', 'aal2');

    const createRes = await request(app)
      .post('/api/seller/payout-accounts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        channel: 'MONCASH',
        accountHolderName: 'Jean Woodly',
        walletPhone: '+509 3712-3456',
        isDefault: true,
        currentPassword: 'AdminStrongPassword123',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.payoutAccount).toMatchObject({
      id: 'acct-moncash-001',
      channel: 'MONCASH',
      accountHolderName: 'Jean Woodly',
      accountLast4: '3456',
      isDefault: true,
    });
    expect(createRes.body.withdrawalLockedUntil).toBeTruthy();
    // Telefone nunca fica em texto puro no campo criptografado AES-256-GCM
    expect(encryptedStoredValue.startsWith('v1:')).toBe(true);
    expect(encryptedStoredValue).not.toContain('3712');

    const walletRes = await request(app)
      .get('/api/seller/wallet')
      .set('Authorization', `Bearer ${token}`);

    expect(walletRes.status).toBe(200);
    expect(walletRes.body.security.kycApproved).toBe(true);
    expect(walletRes.body.security.isWithdrawalLocked).toBe(true);
    expect(walletRes.body.payoutAccounts).toHaveLength(1);
    expect(walletRes.body.payoutAccounts[0].accountLast4).toBe('3456');
    expect(rlsRolesSeen).toContain('ADMIN');
  });

  it('still requires KYC for SELLER accounts and returns 400 INVALID_CURRENT_PASSWORD (not 401) on wrong password', async () => {
    const sellerId = 'seller-nokyc-3333-4333-8333-333333333333';
    mockAuthenticatedUser({
      id: sellerId,
      supabaseUserId: 'supa-seller-nokyc',
      role: 'SELLER',
    });

    vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (fn: unknown) => {
      const tx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: sellerId,
            email: 'seller@hteasy.test',
            name: 'Seller Pending',
            role: 'SELLER',
            sellerStatus: 'UNDER_REVIEW',
            documentNumberHash: null,
            twoFactorEnabled: true,
          }),
        },
      };
      return (fn as (t: typeof tx) => Promise<unknown>)(tx);
    }) as never);

    const token = makeFakeJwt('supa-seller-nokyc', 'aal2');
    const noKycRes = await request(app)
      .post('/api/seller/payout-accounts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        channel: 'MONCASH',
        accountHolderName: 'Seller Pending',
        walletPhone: '+509 3712-9999',
        currentPassword: 'Password123',
      });

    expect(noKycRes.status).toBe(403);
    expect(noKycRes.body.code).toBe('KYC_REQUIRED');

    // Agora com KYC aprovado mas senha incorreta -> 400 INVALID_CURRENT_PASSWORD (evita loop de refresh 401)
    vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (fn: unknown) => {
      const tx = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: sellerId,
            email: 'seller@hteasy.test',
            name: 'Seller Approved',
            role: 'SELLER',
            sellerStatus: 'APPROVED',
            documentNumberHash: 'doc-hash-ok',
            twoFactorEnabled: true,
          }),
        },
      };
      return (fn as (t: typeof tx) => Promise<unknown>)(tx);
    }) as never);

    vi.spyOn(supabaseLib, 'createSupabaseAnonClient').mockReturnValue({
      auth: {
        signInWithPassword: vi
          .fn()
          .mockResolvedValue({ error: { message: 'Invalid login credentials' } }),
      },
    } as never);

    const wrongPwdRes = await request(app)
      .post('/api/seller/payout-accounts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        channel: 'MONCASH',
        accountHolderName: 'Seller Approved',
        walletPhone: '+509 3712-9999',
        currentPassword: 'WrongPassword',
      });

    expect(wrongPwdRes.status).toBe(400);
    expect(wrongPwdRes.body.code).toBe('INVALID_CURRENT_PASSWORD');
  });
});
