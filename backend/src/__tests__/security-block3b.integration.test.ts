import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import {
  cleanupTestUsers,
  promoteUserWithMfa,
} from './helpers/authTestHelper';

describe('Security Block 3B — Real Escrow, KYC Atomic Withdrawals, Refund Approval & Interrupted Payment Recovery', () => {
  const stamp = Date.now();
  const password = 'Password123!';
  const createdUserIds: string[] = [];

  let categoryId = '';
  let sellerId = '';
  let sellerToken = '';
  let adminToken = '';
  let buyerToken = '';
  let productId = '';

  beforeAll(async () => {
    process.env.PAYMENT_MODE = 'sandbox';
    const category = await prisma.category.findFirst();
    if (!category) throw new Error('Seed category required');
    categoryId = category.id;

    const [sellerRes, adminRes, buyerRes] = await Promise.all([
      request(app).post('/api/auth/register').send({
        name: 'Sec3B Seller',
        email: `sec3b.seller.${stamp}@hteasy.test`,
        password,
        wantsToSell: true,
      }),
      request(app).post('/api/auth/register').send({
        name: 'Sec3B Admin',
        email: `sec3b.admin.${stamp}@hteasy.test`,
        password,
      }),
      request(app).post('/api/auth/register').send({
        name: 'Sec3B Buyer',
        email: `sec3b.buyer.${stamp}@hteasy.test`,
        password,
      }),
    ]);

    sellerId = sellerRes.body.user.id;
    createdUserIds.push(sellerId, adminRes.body.user.id, buyerRes.body.user.id);

    const [promotedSeller, promotedAdmin] = await Promise.all([
      promoteUserWithMfa(sellerId, sellerRes.body.token, 'SELLER'),
      promoteUserWithMfa(adminRes.body.user.id, adminRes.body.token, 'ADMIN'),
    ]);

    // Simula KYC aprovado (documento verificado)
    await prisma.user.update({
      where: { id: sellerId },
      data: {
        sellerStatus: 'APPROVED',
        documentNumberHash: `kyc-hash-${stamp}`,
      },
    });

    sellerToken = promotedSeller.token;
    adminToken = promotedAdmin.token;
    buyerToken = buyerRes.body.token;

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        title: `Escrow Prod ${stamp}`,
        description: 'Produto para testar Escrow real, saques e reembolso.',
        priceCents: 2000, // $20 -> net $18 após 10% taxa
        stock: 20,
        categoryId,
      });
    expect(prodRes.status).toBe(201);
    productId = prodRes.body.product.id;
  });

  afterAll(async () => {
    await cleanupTestUsers(createdUserIds);
  });

  async function createAndPayOrder(fulfillmentType: 'DELIVERY' | 'PICKUP' = 'DELIVERY') {
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ productId, quantity: 1 });

    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        fulfillmentType,
        ...(fulfillmentType === 'DELIVERY'
          ? { shippingAddress: '100 Rue Delmas, Port-au-Prince, Haiti' }
          : { recipientName: 'Jean Family', recipientPhone: '+50937001122' }),
        paymentProvider: 'STRIPE',
      });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.order.id as string;

    // Antes de pagar, status de recuperação deve indicar NOT_CHARGED
    const preStatus = await request(app)
      .get(`/api/payments/${orderId}/status`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(preStatus.status).toBe(200);
    expect(preStatus.body.recoveryState).toBe('NOT_CHARGED');

    const payRes = await request(app)
      .post(`/api/payments/${orderId}/simulate`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ event: 'payment.succeeded' });
    expect(payRes.status).toBe(200);

    // Após pagar, status de recuperação deve indicar CONFIRMED
    const postStatus = await request(app)
      .get(`/api/payments/${orderId}/status`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(postStatus.status).toBe(200);
    expect(postStatus.body.recoveryState).toBe('CONFIRMED');

    return orderRes.body.order as { id: string; pickupCode?: string | null };
  }

  it('holds escrow on payment, releases on delivery proof, enforces 48h lock, and prevents double withdrawal under race condition', async () => {
    const order = await createAndPayOrder('PICKUP');

    // Saldo entra como HELD ($18.00 = 1800 cents), availableCents = 0
    const walletBefore = await request(app)
      .get('/api/seller/wallet')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(walletBefore.status).toBe(200);
    expect(walletBefore.body.wallet.heldCents).toBeGreaterThanOrEqual(1800);
    expect(walletBefore.body.wallet.availableCents).toBe(0);

    // Cadastra conta MonCash -> ativa trava de 48h
    const acctRes = await request(app)
      .post('/api/seller/payout-accounts')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        channel: 'MONCASH',
        accountHolderName: 'Sec3B Seller',
        walletPhone: '+509 3700-4455',
        currentPassword: password,
      });
    expect(acctRes.status).toBe(201);
    expect(acctRes.body.payoutAccount.accountLast4).toBe('4455');
    const payoutAccountId = acctRes.body.payoutAccount.id as string;

    // Valida código de retirada -> libera Escrow imediatamente (Opção 1)
    const pickupRes = await request(app)
      .post(`/api/seller/orders/${order.id}/verify-pickup`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ pickupCode: order.pickupCode });
    expect(pickupRes.status).toBe(200);

    // Tenta sacar durante a trava de 48h -> 403 WITHDRAWAL_LOCKED_48H
    const lockedRes = await request(app)
      .post('/api/seller/withdrawals')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        payoutAccountId,
        amountCents: 1500,
        currentPassword: password,
      });
    expect(lockedRes.status).toBe(403);
    expect(lockedRes.body.code).toBe('WITHDRAWAL_LOCKED_48H');

    // Expira a trava de 48h no banco para testar corrida de saque atômico
    await prisma.user.update({
      where: { id: sellerId },
      data: { withdrawalLockedUntil: new Date(Date.now() - 1000) },
    });

    // Dois saques simultâneos de $15.00 para saldo disponível de $18.00 -> exatamente 1 vence!
    const [w1, w2] = await Promise.all([
      request(app)
        .post('/api/seller/withdrawals')
        .set('Authorization', `Bearer ${sellerToken}`)
        .send({
          payoutAccountId,
          amountCents: 1500,
          currentPassword: password,
        }),
      request(app)
        .post('/api/seller/withdrawals')
        .set('Authorization', `Bearer ${sellerToken}`)
        .send({
          payoutAccountId,
          amountCents: 1500,
          currentPassword: password,
        }),
    ]);

    expect([w1.status, w2.status].sort()).toEqual([201, 400]);
    const winner = w1.status === 201 ? w1 : w2;
    const loser = w1.status === 400 ? w1 : w2;
    expect(loser.body.code).toBe('INSUFFICIENT_AVAILABLE_BALANCE');

    // Admin rejeita o saque -> saldo de $15.00 volta atomicamente para availableCents ($18.00)
    const rejectRes = await request(app)
      .patch(`/api/admin/withdrawals/${winner.body.withdrawal.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'REJECTED',
        rejectionReason: 'Dados da conta para teste de estorno.',
      });
    expect(rejectRes.status).toBe(200);

    const walletAfterReject = await request(app)
      .get('/api/seller/wallet')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(walletAfterReject.body.wallet.availableCents).toBe(1800);
  });

  it('auto-refunds pre-shipment cancellation and requires admin approval for post-shipment refund with escrow freeze', async () => {
    // 1. Pré-envio -> reembolso automático
    const preOrder = await createAndPayOrder('DELIVERY');
    const preRefund = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        orderId: preOrder.id,
        reason: 'Desisti antes do vendedor enviar.',
      });
    expect(preRefund.status).toBe(201);
    expect(preRefund.body.autoRefunded).toBe(true);
    expect(preRefund.body.refundRequest.status).toBe('AUTO_APPROVED');

    // 2. Pós-envio -> PENDING_ADMIN + congela escrow (DISPUTED) -> Admin aprova -> REFUNDED
    const postOrder = await createAndPayOrder('DELIVERY');
    const shipRes = await request(app)
      .patch(`/api/seller/orders/${postOrder.id}/status`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ status: 'SHIPPED' });
    expect(shipRes.status).toBe(200);

    const postRefund = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        orderId: postOrder.id,
        reason: 'Produto chegou com defeito após envio.',
      });
    expect(postRefund.status).toBe(201);
    expect(postRefund.body.autoRefunded).toBe(false);
    expect(postRefund.body.refundRequest.status).toBe('PENDING_ADMIN');

    const disputedEscrow = await prisma.escrowEntry.findFirst({
      where: { orderId: postOrder.id },
    });
    expect(disputedEscrow?.status).toBe('DISPUTED');

    const approveRes = await request(app)
      .patch(`/api/admin/refunds/${postRefund.body.refundRequest.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'APPROVED',
        reviewNote: 'Comprovado defeito na entrega.',
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.refundRequest.status).toBe('APPROVED');

    const refundedEscrow = await prisma.escrowEntry.findFirst({
      where: { orderId: postOrder.id },
    });
    expect(refundedEscrow?.status).toBe('REFUNDED');
  });
});
