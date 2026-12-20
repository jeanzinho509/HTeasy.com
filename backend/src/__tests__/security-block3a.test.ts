import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { signWebhookPayload } from '../lib/webhookSignature';
import {
  cleanupTestUsers,
  promoteUserWithMfa,
} from './helpers/authTestHelper';

describe('Security Block 3A — Idempotency, HMAC Webhooks, Atomic Stock/Refund/Coupons under Race Conditions', () => {
  const stamp = Date.now();
  const password = 'Password123!';
  const createdUserIds: string[] = [];
  const createdCouponIds: string[] = [];
  const createdExternalPaymentIds: string[] = [];

  let categoryId = '';
  let sellerToken = '';
  let buyerAToken = '';
  let buyerBToken = '';
  let buyerCToken = '';

  function sendSignedWebhook(
    payload: Record<string, unknown>,
    secret = process.env.PAYMENT_WEBHOOK_SECRET || 'hteasy-test-webhook-secret',
    timestampSeconds?: number
  ) {
    const raw = JSON.stringify(payload);
    const { timestamp, signature } = signWebhookPayload(
      raw,
      secret,
      timestampSeconds
    );
    return request(app)
      .post('/api/payments/webhook/simulated')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', timestamp)
      .set('x-webhook-signature', signature)
      .send(raw);
  }

  beforeAll(async () => {
    process.env.PAYMENT_MODE = 'sandbox';
    if (!process.env.PAYMENT_WEBHOOK_SECRET) {
      process.env.PAYMENT_WEBHOOK_SECRET = 'hteasy-test-webhook-secret';
    }

    const category = await prisma.category.findFirst();
    if (!category) throw new Error('Seed category required');
    categoryId = category.id;

    const [sellerRes, buyerARes, buyerBRes, buyerCRes] = await Promise.all([
      request(app).post('/api/auth/register').send({
        name: 'Sec3 Seller',
        email: `sec3.seller.${stamp}@hteasy.test`,
        password,
        wantsToSell: true,
      }),
      request(app).post('/api/auth/register').send({
        name: 'Sec3 Buyer A',
        email: `sec3.buyera.${stamp}@hteasy.test`,
        password,
      }),
      request(app).post('/api/auth/register').send({
        name: 'Sec3 Buyer B',
        email: `sec3.buyerb.${stamp}@hteasy.test`,
        password,
      }),
      request(app).post('/api/auth/register').send({
        name: 'Sec3 Buyer C',
        email: `sec3.buyerc.${stamp}@hteasy.test`,
        password,
      }),
    ]);

    createdUserIds.push(
      sellerRes.body.user.id,
      buyerARes.body.user.id,
      buyerBRes.body.user.id,
      buyerCRes.body.user.id
    );

    const promoted = await promoteUserWithMfa(
      sellerRes.body.user.id,
      sellerRes.body.token,
      'SELLER'
    );
    sellerToken = promoted.token;
    buyerAToken = buyerARes.body.token;
    buyerBToken = buyerBRes.body.token;
    buyerCToken = buyerCRes.body.token;
  });

  afterAll(async () => {
    if (createdExternalPaymentIds.length > 0) {
      await prisma.webhookEvent.deleteMany({
        where: { externalPaymentId: { in: createdExternalPaymentIds } },
      });
    }
    if (createdCouponIds.length > 0) {
      await prisma.coupon.deleteMany({
        where: { id: { in: createdCouponIds } },
      });
    }
    await cleanupTestUsers(createdUserIds);
  });

  it('prevents duplicate orders on retry with same Idempotency-Key and rejects conflicting payload reuse', async () => {
    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        title: `Idemp Product ${stamp}`,
        description: 'Produto para teste de idempotência no checkout.',
        priceCents: 2000,
        stock: 5,
        categoryId,
      });
    expect(prodRes.status).toBe(201);
    const productId = prodRes.body.product.id as string;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId, quantity: 1 });

    const idemKey = `order-idemp-${stamp}`;
    const payload = {
      fulfillmentType: 'DELIVERY',
      shippingAddress: '50 Rue Panamericaine, Petion-Ville, Haiti',
      paymentProvider: 'STRIPE',
    };

    const first = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(first.status).toBe(201);
    createdExternalPaymentIds.push(first.body.order.payment.externalId);

    // Reenvio com mesma chave e mesmo payload -> retorna mesmo pedido sem descontar estoque novamente
    const replay = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(replay.status).toBe(201);
    expect(replay.headers['idempotency-replayed']).toBe('true');
    expect(replay.body.order.id).toBe(first.body.order.id);

    const dbProd = await prisma.product.findUnique({ where: { id: productId } });
    expect(dbProd?.stock).toBe(4);

    // Reuso da mesma chave com payload diferente -> 409 IDEMPOTENCY_KEY_CONFLICT
    const conflict = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ ...payload, paymentProvider: 'MONCASH' });
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });

  it('allows only ONE winner when two buyers race simultaneously for the last item in stock', async () => {
    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        title: `Last Item Race ${stamp}`,
        description: 'Produto com exatamente 1 unidade para teste de corrida.',
        priceCents: 3000,
        stock: 1,
        categoryId,
      });
    expect(prodRes.status).toBe(201);
    const productId = prodRes.body.product.id as string;

    await Promise.all([
      request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({ productId, quantity: 1 }),
      request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${buyerBToken}`)
        .send({ productId, quantity: 1 }),
    ]);

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({
          fulfillmentType: 'DELIVERY',
          shippingAddress: '10 Rue A, Port-au-Prince, Haiti',
          paymentProvider: 'STRIPE',
        }),
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${buyerBToken}`)
        .send({
          fulfillmentType: 'DELIVERY',
          shippingAddress: '20 Rue B, Port-au-Prince, Haiti',
          paymentProvider: 'STRIPE',
        }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 400]);

    const loser = resA.status === 400 ? resA : resB;
    expect(loser.body.code).toBe('INSUFFICIENT_STOCK');

    const dbProd = await prisma.product.findUnique({ where: { id: productId } });
    expect(dbProd?.stock).toBe(0);
  });

  it('rejects client-supplied subtotalCents on coupon validation and prevents reusing a coupon twice', async () => {
    const couponCode = `RACE${String(stamp).slice(-6)}`;
    const coupon = await prisma.coupon.create({
      data: {
        code: couponCode,
        description: 'Cupom de teste de corrida',
        discountType: 'PERCENTAGE',
        discountValue: 10,
        minOrderCents: 1000,
        maxUses: 5,
        firstOrderOnly: false,
        active: true,
      },
    });
    createdCouponIds.push(coupon.id);

    // Enviar subtotalCents pelo cliente deve ser rejeitado (400 VALIDATION_ERROR)
    const tamperedValidate = await request(app)
      .post('/api/coupons/validate')
      .set('Authorization', `Bearer ${buyerCToken}`)
      .send({ code: couponCode, subtotalCents: 999999 });
    expect(tamperedValidate.status).toBe(400);

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        title: `Coupon Prod ${stamp}`,
        description: 'Produto para testar cupom único por usuário.',
        priceCents: 2500,
        stock: 10,
        categoryId,
      });
    const productId = prodRes.body.product.id as string;

    // 1º uso válido pelo comprador C
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerCToken}`)
      .send({ productId, quantity: 1 });

    const firstOrder = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerCToken}`)
      .send({
        fulfillmentType: 'DELIVERY',
        shippingAddress: '30 Rue C, Port-au-Prince, Haiti',
        paymentProvider: 'STRIPE',
        couponCode,
      });
    expect(firstOrder.status).toBe(201);
    expect(firstOrder.body.order.discountCents).toBe(250);

    // 2ª tentativa com o mesmo cupom pelo mesmo comprador -> bloqueada
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerCToken}`)
      .send({ productId, quantity: 1 });

    const secondOrder = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerCToken}`)
      .send({
        fulfillmentType: 'DELIVERY',
        shippingAddress: '30 Rue C, Port-au-Prince, Haiti',
        paymentProvider: 'STRIPE',
        couponCode,
      });
    expect(secondOrder.status).toBe(400);
    expect(secondOrder.body.code).toBe('COUPON_ALREADY_USED');
  });

  it('enforces HMAC webhook signature, deduplicates webhook retries, and prevents double stock restore on concurrent refunds', async () => {
    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        title: `Refund Race ${stamp}`,
        description: 'Produto para teste de reembolso simultâneo e HMAC.',
        priceCents: 4000,
        stock: 5,
        categoryId,
      });
    const productId = prodRes.body.product.id as string;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerCToken}`)
      .send({ productId, quantity: 2 });

    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerCToken}`)
      .send({
        fulfillmentType: 'DELIVERY',
        shippingAddress: '40 Rue D, Port-au-Prince, Haiti',
        paymentProvider: 'STRIPE',
      });
    expect(orderRes.status).toBe(201);

    const orderId = orderRes.body.order.id as string;
    const externalId = orderRes.body.order.payment.externalId as string;
    createdExternalPaymentIds.push(externalId);

    // 1. Webhook com assinatura antiga (sem HMAC) -> 401
    const legacyHeader = await request(app)
      .post('/api/payments/webhook/simulated')
      .set('x-webhook-secret', process.env.PAYMENT_WEBHOOK_SECRET || '')
      .send({ externalId, event: 'payment.succeeded' });
    expect(legacyHeader.status).toBe(401);

    // 2. Webhook com timestamp expirado (> 5 min) -> 401
    const oldTs = Math.floor(Date.now() / 1000) - 600;
    const expiredHook = await sendSignedWebhook(
      { eventId: `evt-exp-${stamp}`, externalId, event: 'payment.succeeded' },
      process.env.PAYMENT_WEBHOOK_SECRET!,
      oldTs
    );
    expect(expiredHook.status).toBe(401);

    // 3. Webhook válido com HMAC -> 200 e confirma pagamento
    const validEventId = `evt-paid-${stamp}`;
    const validHook = await sendSignedWebhook({
      eventId: validEventId,
      externalId,
      event: 'payment.succeeded',
    });
    expect(validHook.status).toBe(200);
    expect(validHook.body.duplicate).toBe(false);
    expect(validHook.body.order.status).toBe('PAID');

    // 4. Reenvio do mesmo webhook (idempotência) -> 200 duplicate: true
    const replayHook = await sendSignedWebhook({
      eventId: validEventId,
      externalId,
      event: 'payment.succeeded',
    });
    expect(replayHook.status).toBe(200);
    expect(replayHook.body.duplicate).toBe(true);

    // 5. Três reembolsos disparados AO MESMO TEMPO -> estoque deve voltar de 3 para 5 (nunca 7 ou 9!)
    const [r1, r2, r3] = await Promise.all([
      request(app)
        .post(`/api/payments/${orderId}/simulate`)
        .set('Authorization', `Bearer ${buyerCToken}`)
        .send({ event: 'payment.refunded' }),
      request(app)
        .post(`/api/payments/${orderId}/simulate`)
        .set('Authorization', `Bearer ${buyerCToken}`)
        .send({ event: 'payment.refunded' }),
      request(app)
        .post(`/api/payments/${orderId}/simulate`)
        .set('Authorization', `Bearer ${buyerCToken}`)
        .send({ event: 'payment.refunded' }),
    ]);

    expect([r1.status, r2.status, r3.status]).toEqual([200, 200, 200]);

    const afterRefundProd = await prisma.product.findUnique({
      where: { id: productId },
    });
    expect(afterRefundProd?.stock).toBe(5);
  });
});