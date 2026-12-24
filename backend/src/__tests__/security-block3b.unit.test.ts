import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  decryptSensitivePayload,
  encryptSensitivePayload,
  extractLast4Digits,
} from '../lib/encryption';
import {
  computeAutoReleaseDate,
  ESCROW_AUTO_RELEASE_DAYS,
  escrowService,
} from '../services/escrow.service';
import {
  MAX_DAILY_WITHDRAWAL_CENTS,
  MIN_WITHDRAWAL_CENTS,
  withdrawalService,
} from '../services/withdrawal.service';
import { refundService } from '../services/refund.service';
import {
  isOrderAlreadyShippedOrDelivered,
  paymentService,
} from '../services/payment.service';
import { prisma } from '../lib/prisma';
import * as supabaseLib from '../lib/supabase';

describe('Security Block 3B — Escrow, KYC Withdrawals, Refunds & Interrupted Payment (Unit Abuse Suite)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('encrypts and authenticates payout details with AES-256-GCM and rejects tampered ciphertexts', () => {
    const encrypted = encryptSensitivePayload({
      bankName: 'Sogebank',
      accountNumber: '123456789012',
    });

    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted).not.toContain('123456789012');
    expect(encrypted).not.toContain('Sogebank');

    const decrypted = decryptSensitivePayload<{
      bankName: string;
      accountNumber: string;
    }>(encrypted);
    expect(decrypted).toEqual({
      bankName: 'Sogebank',
      accountNumber: '123456789012',
    });

    // Adulterar o authTag/ciphertext deve falhar na autenticação GCM
    const parts = encrypted.split(':');
    parts[3] = `${parts[3].slice(0, -2)}${parts[3].endsWith('00') ? 'ff' : '00'}`;
    expect(() => decryptSensitivePayload(parts.join(':'))).toThrow();

    expect(extractLast4Digits('+509 3700-9876')).toBe('9876');
  });

  it('computes 8-day automatic escrow release window after shipment', () => {
    const shippedAt = new Date('2026-12-24T12:00:00.000Z');
    const releaseAt = computeAutoReleaseDate(shippedAt);
    const diffDays =
      (releaseAt.getTime() - shippedAt.getTime()) / (24 * 60 * 60 * 1000);
    expect(diffDays).toBe(ESCROW_AUTO_RELEASE_DAYS);
    expect(diffDays).toBe(8);
  });

  it('enforces withdrawal minimum ($10), daily cap ($500), 2FA, KYC, and 48h lock', async () => {
    await expect(
      withdrawalService.requestWithdrawal('seller-1', {
        payoutAccountId: '00000000-0000-0000-0000-000000000001',
        amountCents: MIN_WITHDRAWAL_CENTS - 1,
        currentPassword: 'Password123!',
      })
    ).rejects.toMatchObject({
      code: 'WITHDRAWAL_BELOW_MINIMUM',
      statusCode: 400,
    });

    await expect(
      withdrawalService.requestWithdrawal('seller-1', {
        payoutAccountId: '00000000-0000-0000-0000-000000000001',
        amountCents: MAX_DAILY_WITHDRAWAL_CENTS + 1,
        currentPassword: 'Password123!',
      })
    ).rejects.toMatchObject({
      code: 'DAILY_WITHDRAWAL_LIMIT_EXCEEDED',
      statusCode: 400,
    });

    vi.spyOn(
      escrowService,
      'reconcileMaturedEntriesForSeller'
    ).mockResolvedValue(0);

    // Sem 2FA -> 403 MFA_SETUP_REQUIRED
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'seller-1',
      email: 'seller@hteasy.test',
      name: 'Seller',
      isActive: true,
      sellerStatus: 'APPROVED',
      documentNumberHash: 'hash-doc',
      twoFactorEnabled: false,
      withdrawalLockedUntil: null,
    } as never);

    await expect(
      withdrawalService.requestWithdrawal('seller-1', {
        payoutAccountId: '00000000-0000-0000-0000-000000000001',
        amountCents: 1500,
        currentPassword: 'Password123!',
      })
    ).rejects.toMatchObject({
      code: 'MFA_SETUP_REQUIRED',
      statusCode: 403,
    });

    // Sem KYC aprovado -> 403 KYC_REQUIRED
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'seller-1',
      email: 'seller@hteasy.test',
      name: 'Seller',
      isActive: true,
      sellerStatus: 'UNDER_REVIEW',
      documentNumberHash: null,
      twoFactorEnabled: true,
      withdrawalLockedUntil: null,
    } as never);

    await expect(
      withdrawalService.requestWithdrawal('seller-1', {
        payoutAccountId: '00000000-0000-0000-0000-000000000001',
        amountCents: 1500,
        currentPassword: 'Password123!',
      })
    ).rejects.toMatchObject({
      code: 'KYC_REQUIRED',
      statusCode: 403,
    });

    // Com trava de 48h ativa -> 403 WITHDRAWAL_LOCKED_48H
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'seller-1',
      email: 'seller@hteasy.test',
      name: 'Seller',
      isActive: true,
      sellerStatus: 'APPROVED',
      documentNumberHash: 'hash-doc',
      twoFactorEnabled: true,
      withdrawalLockedUntil: new Date(Date.now() + 24 * 60 * 60 * 1000),
    } as never);

    await expect(
      withdrawalService.requestWithdrawal('seller-1', {
        payoutAccountId: '00000000-0000-0000-0000-000000000001',
        amountCents: 1500,
        currentPassword: 'Password123!',
      })
    ).rejects.toMatchObject({
      code: 'WITHDRAWAL_LOCKED_48H',
      statusCode: 403,
    });
  });

  it('rejects withdrawal when available balance is insufficient even if held escrow exists, and enforces daily cap sum', async () => {
    vi.spyOn(
      escrowService,
      'reconcileMaturedEntriesForSeller'
    ).mockResolvedValue(0);

    vi.spyOn(supabaseLib, 'createSupabaseAnonClient').mockReturnValue({
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      },
    } as never);

    const approvedUser = {
      id: 'seller-1',
      email: 'seller@hteasy.test',
      name: 'Seller',
      isActive: true,
      sellerStatus: 'APPROVED',
      documentNumberHash: 'hash-doc',
      twoFactorEnabled: true,
      withdrawalLockedUntil: null,
    };

    // Caso 1: saldo disponível insuficiente (updateMany retorna count: 0)
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(
      approvedUser as never
    );
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb) => {
      const tx = {
        payoutAccount: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'acct-1',
            channel: 'MONCASH',
            accountLabel: 'MonCash ****1234',
          }),
        },
        sellerWallet: {
          upsert: vi.fn().mockResolvedValue({}),
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        $queryRaw: vi.fn().mockResolvedValue([{ id: 'w1' }]),
        withdrawalRequest: {
          aggregate: vi.fn().mockResolvedValue({ _sum: { amountCents: 0 } }),
        },
      };
      return cb(tx as never);
    });

    await expect(
      withdrawalService.requestWithdrawal('seller-1', {
        payoutAccountId: 'acct-1',
        amountCents: 2000,
        currentPassword: 'Password123!',
      })
    ).rejects.toMatchObject({
      code: 'INSUFFICIENT_AVAILABLE_BALANCE',
      statusCode: 400,
    });

    // Caso 2: já sacou $450 nas últimas 24h e tenta sacar mais $100 -> excede $500/dia
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(
      approvedUser as never
    );
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb) => {
      const tx = {
        payoutAccount: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'acct-1',
            channel: 'NATCASH',
            accountLabel: 'NatCash ****5678',
          }),
        },
        sellerWallet: {
          upsert: vi.fn().mockResolvedValue({}),
        },
        $queryRaw: vi.fn().mockResolvedValue([{ id: 'w1' }]),
        withdrawalRequest: {
          aggregate: vi
            .fn()
            .mockResolvedValue({ _sum: { amountCents: 45000 } }),
        },
      };
      return cb(tx as never);
    });

    await expect(
      withdrawalService.requestWithdrawal('seller-1', {
        payoutAccountId: 'acct-1',
        amountCents: 10000,
        currentPassword: 'Password123!',
      })
    ).rejects.toMatchObject({
      code: 'DAILY_WITHDRAWAL_LIMIT_EXCEEDED',
      statusCode: 400,
    });
  });

  it('blocks buyer self-refund on shipped/delivered orders via /simulate and enforces 4-eyes rule on admin refund review', async () => {
    process.env.PAYMENT_MODE = 'sandbox';

    expect(
      isOrderAlreadyShippedOrDelivered({
        status: 'PAID',
        pickedUpAt: null,
        shipment: { status: 'PREPARING' },
      })
    ).toBe(false);

    expect(
      isOrderAlreadyShippedOrDelivered({
        status: 'SHIPPED',
        pickedUpAt: null,
        shipment: { status: 'IN_TRANSIT' },
      })
    ).toBe(true);

    // Comprador tentando simular reembolso de pedido já enviado -> 403
    vi.spyOn(prisma.order, 'findUnique').mockResolvedValueOnce({
      id: 'order-shipped-1',
      buyerId: 'buyer-1',
      status: 'SHIPPED',
      pickedUpAt: null,
      payment: { id: 'pay-1', status: 'SUCCEEDED', provider: 'MONCASH' },
      shipment: { status: 'IN_TRANSIT' },
    } as never);

    await expect(
      paymentService.simulateAction(
        'order-shipped-1',
        { id: 'buyer-1', role: 'BUYER' },
        'payment.refunded'
      )
    ).rejects.toMatchObject({
      code: 'REFUND_REQUIRES_ADMIN_APPROVAL',
      statusCode: 403,
    });

    // Princípio de 4 olhos: admin tentando aprovar o próprio pedido de reembolso -> 403
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb) => {
      const tx = {
        refundRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'ref-1',
            orderId: 'order-1',
            requestedById: 'admin-self',
            status: 'PENDING_ADMIN',
            order: { items: [], payment: null },
          }),
        },
      };
      return cb(tx as never);
    });

    await expect(
      refundService.reviewRefund('ref-1', 'admin-self', {
        decision: 'APPROVED',
      })
    ).rejects.toMatchObject({
      code: 'SELF_APPROVAL_FORBIDDEN',
      statusCode: 403,
    });
  });

  it('auto-refunds pre-shipment cancellations and freezes escrow (DISPUTED) for post-shipment refund requests', async () => {
    const reverseSpy = vi
      .spyOn(escrowService, 'reverseOrderEscrowForRefund')
      .mockResolvedValue();
    const disputeSpy = vi
      .spyOn(escrowService, 'markOrderEscrowDisputed')
      .mockResolvedValue();

    // 1. Pré-envio (PAID + PREPARING) -> reembolso automático imediato
    const stockIncrement = vi.fn().mockResolvedValue({});
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb) => {
      const tx = {
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'order-pre-ship',
            buyerId: 'buyer-1',
            status: 'PAID',
            pickedUpAt: null,
            payment: { id: 'pay-pre', status: 'SUCCEEDED', amountCents: 3000 },
            shipment: { status: 'PREPARING' },
            items: [{ productId: 'prod-1', quantity: 2 }],
            refundRequest: null,
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        payment: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        refundRequest: {
          create: vi.fn().mockResolvedValue({
            id: 'ref-auto-1',
            status: 'AUTO_APPROVED',
            autoApproved: true,
          }),
        },
        product: { update: stockIncrement },
      };
      return cb(tx as never);
    });

    const preResult = await refundService.requestRefund('buyer-1', {
      orderId: 'order-pre-ship',
      reason: 'Comprei o modelo errado antes do envio.',
    });

    expect(preResult.autoRefunded).toBe(true);
    expect(preResult.refundRequest.status).toBe('AUTO_APPROVED');
    expect(stockIncrement).toHaveBeenCalledTimes(1);
    expect(reverseSpy).toHaveBeenCalledTimes(1);

    // 2. Pós-envio (SHIPPED) -> PENDING_ADMIN + congela escrow (DISPUTED)
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb) => {
      const tx = {
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'order-post-ship',
            buyerId: 'buyer-1',
            status: 'SHIPPED',
            pickedUpAt: null,
            payment: { id: 'pay-post', status: 'SUCCEEDED', amountCents: 4500 },
            shipment: { status: 'IN_TRANSIT' },
            items: [{ productId: 'prod-2', quantity: 1 }],
            refundRequest: null,
          }),
        },
        refundRequest: {
          create: vi.fn().mockResolvedValue({
            id: 'ref-pending-1',
            status: 'PENDING_ADMIN',
            autoApproved: false,
          }),
        },
      };
      return cb(tx as never);
    });

    const postResult = await refundService.requestRefund('buyer-1', {
      orderId: 'order-post-ship',
      reason: 'Produto chegou avariado na embalagem.',
    });

    expect(postResult.autoRefunded).toBe(false);
    expect(postResult.refundRequest.status).toBe('PENDING_ADMIN');
    expect(disputeSpy).toHaveBeenCalledTimes(1);
  });

  it('returns clear interrupted payment recovery states and blocks IDOR access to other buyers orders', async () => {
    // IDOR -> 403 FORBIDDEN
    vi.spyOn(prisma.order, 'findUnique').mockResolvedValueOnce({
      id: 'order-other',
      buyerId: 'buyer-owner',
      status: 'PENDING',
      payment: { id: 'pay-1', status: 'PENDING' },
      refundRequest: null,
    } as never);

    await expect(
      paymentService.getPaymentStatus('order-other', {
        id: 'buyer-attacker',
        role: 'BUYER',
      })
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 });

    // PENDING com IdempotencyKey PROCESSING -> CONFIRMING
    vi.spyOn(prisma.order, 'findUnique').mockResolvedValueOnce({
      id: 'order-confirming',
      buyerId: 'buyer-owner',
      status: 'PENDING',
      payment: {
        id: 'pay-2',
        provider: 'MONCASH',
        mode: 'sandbox',
        status: 'PENDING',
        amountCents: 2500,
        currency: 'HTG',
        chargedAmountCents: 330000,
        exchangeRate: 132,
        failureReason: null,
        paidAt: null,
        refundedAt: null,
        updatedAt: new Date(),
      },
      refundRequest: null,
    } as never);
    vi.spyOn(prisma.idempotencyKey, 'findFirst').mockResolvedValueOnce({
      id: 'idem-1',
    } as never);

    const confirming = await paymentService.getPaymentStatus(
      'order-confirming',
      { id: 'buyer-owner', role: 'BUYER' }
    );
    expect(confirming.recoveryState).toBe('CONFIRMING');

    // SUCCEEDED -> CONFIRMED
    vi.spyOn(prisma.order, 'findUnique').mockResolvedValueOnce({
      id: 'order-confirmed',
      buyerId: 'buyer-owner',
      status: 'PAID',
      payment: {
        id: 'pay-3',
        provider: 'STRIPE',
        mode: 'sandbox',
        status: 'SUCCEEDED',
        amountCents: 2500,
        currency: 'USD',
        chargedAmountCents: 2500,
        exchangeRate: 1,
        failureReason: null,
        paidAt: new Date(),
        refundedAt: null,
        updatedAt: new Date(),
      },
      refundRequest: null,
    } as never);

    const confirmed = await paymentService.getPaymentStatus(
      'order-confirmed',
      { id: 'buyer-owner', role: 'BUYER' }
    );
    expect(confirmed.recoveryState).toBe('CONFIRMED');
  });
});
