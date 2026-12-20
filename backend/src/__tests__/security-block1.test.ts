import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import {
  cleanupTestUsers,
  promoteUserWithMfa,
} from './helpers/authTestHelper';
import { signWebhookPayload } from '../lib/webhookSignature';

function sendSignedWebhook(payload: Record<string, unknown>, secret: string) {
  const raw = JSON.stringify(payload);
  const { timestamp, signature } = signWebhookPayload(raw, secret);
  return request(app)
    .post('/api/payments/webhook/simulated')
    .set('Content-Type', 'application/json')
    .set('x-webhook-timestamp', timestamp)
    .set('x-webhook-signature', signature)
    .send(raw);
}

describe('Security Block 1 — Authorization, Anti-Self-Verification, and Data Leakage', () => {
  const stamp = Date.now();
  const buyerEmail = `sec1.buyer.${stamp}@hteasy.test`;
  const otherBuyerEmail = `sec1.other.${stamp}@hteasy.test`;
  const sellerAEmail = `sec1.sellera.${stamp}@hteasy.test`;
  const sellerBEmail = `sec1.sellerb.${stamp}@hteasy.test`;
  const unverifiedSellerEmail = `sec1.unverified.${stamp}@hteasy.test`;
  const password = 'Password123!';

  let buyerToken = '';
  let buyerId = '';
  let otherBuyerToken = '';
  let otherBuyerId = '';
  let sellerAToken = '';
  let sellerAId = '';
  let sellerBToken = '';
  let sellerBId = '';
  let unverifiedSellerToken = '';
  let unverifiedSellerId = '';

  let categoryId = '';
  let productId = '';
  let deliveryOrderId = '';
  let deliveryPaymentExternalId = '';
  let pickupOrderId = '';
  let pickupPaymentExternalId = '';
  let realPickupCode = '';

  beforeAll(async () => {
    const category = await prisma.category.findFirst();
    if (!category) {
      throw new Error('Seed category required to run security tests.');
    }
    categoryId = category.id;

    const [buyerRes, otherRes, sellerARes, sellerBRes, unverifiedRes] =
      await Promise.all([
        request(app).post('/api/auth/register').send({
          name: 'Sec Buyer A',
          email: buyerEmail,
          password,
        }),
        request(app).post('/api/auth/register').send({
          name: 'Sec Buyer B',
          email: otherBuyerEmail,
          password,
        }),
        request(app).post('/api/auth/register').send({
          name: 'Sec Seller A',
          email: sellerAEmail,
          password,
          wantsToSell: true,
        }),
        request(app).post('/api/auth/register').send({
          name: 'Sec Seller B',
          email: sellerBEmail,
          password,
          wantsToSell: true,
        }),
        request(app).post('/api/auth/register').send({
          name: 'Unverified Seller',
          email: unverifiedSellerEmail,
          password,
          wantsToSell: true,
        }),
      ]);

    buyerToken = buyerRes.body.token;
    buyerId = buyerRes.body.user.id;
    otherBuyerToken = otherRes.body.token;
    otherBuyerId = otherRes.body.user.id;
    sellerAId = sellerARes.body.user.id;
    sellerBId = sellerBRes.body.user.id;
    unverifiedSellerToken = unverifiedRes.body.token;
    unverifiedSellerId = unverifiedRes.body.user.id;

    // Promove Seller A e Seller B com e-mail verificado + 2FA real (aal2)
    const [promotedA, promotedB] = await Promise.all([
      promoteUserWithMfa(sellerAId, sellerARes.body.token, 'SELLER'),
      promoteUserWithMfa(sellerBId, sellerBRes.body.token, 'SELLER'),
    ]);
    sellerAToken = promotedA.token;
    sellerBToken = promotedB.token;

    // Promove Unverified Seller a SELLER, mas mantém emailVerified = false
    await prisma.user.update({
      where: { id: unverifiedSellerId },
      data: { role: 'SELLER', emailVerified: false },
    });

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({
        title: `Sec Product ${stamp}`,
        description: 'Produto de teste de segurança do Bloco 1.',
        priceCents: 2500,
        stock: 10,
        categoryId,
      });

    expect(prodRes.status).toBe(201);
    productId = prodRes.body.product.id;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ productId, quantity: 1 });

    const delOrderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        fulfillmentType: 'DELIVERY',
        shippingAddress: '123 Rue Secrete, Port-au-Prince, Haiti',
        recipientName: 'Marie Privada',
        recipientPhone: '+509 3700-9999',
        paymentProvider: 'STRIPE',
      });

    expect(delOrderRes.status).toBe(201);
    deliveryOrderId = delOrderRes.body.order.id;
    deliveryPaymentExternalId = delOrderRes.body.order.payment.externalId;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ productId, quantity: 1 });

    const pickOrderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        fulfillmentType: 'PICKUP',
        isGiftForOther: true,
        recipientName: 'Jean Pickup',
        recipientPhone: '+509 3700-8888',
        paymentProvider: 'MONCASH',
      });

    expect(pickOrderRes.status).toBe(201);
    pickupOrderId = pickOrderRes.body.order.id;
    pickupPaymentExternalId = pickOrderRes.body.order.payment.externalId;
    realPickupCode = pickOrderRes.body.order.pickupCode;
    expect(realPickupCode).toBeTruthy();
  });

  afterAll(async () => {
    await cleanupTestUsers([
      buyerId,
      otherBuyerId,
      sellerAId,
      sellerBId,
      unverifiedSellerId,
    ]);
  });

  it('blocks self-verification of emailVerified, phoneVerified, and twoFactorEnabled', async () => {
    const res = await request(app)
      .patch('/api/profile/security')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        emailVerified: true,
        phoneVerified: true,
        twoFactorEnabled: true,
      });

    expect(res.status).toBe(400);

    const dbUser = await prisma.user.findUnique({ where: { id: buyerId } });
    expect(dbUser?.emailVerified).toBe(false);
    expect(dbUser?.phoneVerified).toBe(false);
    expect(dbUser?.twoFactorEnabled).toBe(false);
  });

  it('blocks unverified seller from creating products or accessing seller endpoints', async () => {
    const createRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${unverifiedSellerToken}`)
      .send({
        title: 'Produto Nao Verificado',
        description: 'Tentativa sem e-mail verificado.',
        priceCents: 1500,
        stock: 2,
        categoryId,
      });

    expect(createRes.status).toBe(403);
    expect(createRes.body.code).toBe('EMAIL_NOT_VERIFIED');

    const ordersRes = await request(app)
      .get('/api/seller/orders')
      .set('Authorization', `Bearer ${unverifiedSellerToken}`);

    expect(ordersRes.status).toBe(403);
    expect(ordersRes.body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('hides pickupCode, buyer email, and shipping address from seller before payment confirmation', async () => {
    const res = await request(app)
      .get('/api/seller/orders')
      .set('Authorization', `Bearer ${sellerAToken}`);

    expect(res.status).toBe(200);
    const delOrder = res.body.orders.find(
      (o: { id: string }) => o.id === deliveryOrderId
    );
    const pickOrder = res.body.orders.find(
      (o: { id: string }) => o.id === pickupOrderId
    );

    expect(delOrder).toBeDefined();
    expect(delOrder.shippingAddress).toBeNull();
    expect(delOrder.recipientName).toBeNull();
    expect(delOrder.recipientPhone).toBeNull();
    expect(delOrder.buyer.email).toBeUndefined();
    expect(delOrder.pickupCode).toBeUndefined();

    expect(pickOrder).toBeDefined();
    expect(pickOrder.pickupCode).toBeUndefined();
    expect(pickOrder.recipientPhone).toBeNull();
  });

  it('blocks seller from forging PAID/DELIVERED status or shipping unpaid orders', async () => {
    const forgePaid = await request(app)
      .patch(`/api/seller/orders/${deliveryOrderId}/status`)
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({ status: 'PAID' });
    expect(forgePaid.status).toBe(403);

    const shipUnpaid = await request(app)
      .patch(`/api/seller/orders/${deliveryOrderId}/shipment`)
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({ status: 'IN_TRANSIT', carrier: 'HTEasy Express' });
    expect(shipUnpaid.status).toBe(400);
    expect(shipUnpaid.body.code).toBe('PAYMENT_NOT_CONFIRMED');

    const webhookRes = await sendSignedWebhook(
      {
        externalId: deliveryPaymentExternalId,
        event: 'payment.succeeded',
      },
      process.env.PAYMENT_WEBHOOK_SECRET || ''
    );
    expect(webhookRes.status).toBe(200);

    const afterPaidRes = await request(app)
      .get('/api/seller/orders')
      .set('Authorization', `Bearer ${sellerAToken}`);
    const paidDelOrder = afterPaidRes.body.orders.find(
      (o: { id: string }) => o.id === deliveryOrderId
    );
    expect(paidDelOrder.shippingAddress).toContain('123 Rue Secrete');
    expect(paidDelOrder.buyer.email).toBeUndefined();

    const forgeDeliveredStatus = await request(app)
      .patch(`/api/seller/orders/${deliveryOrderId}/status`)
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({ status: 'DELIVERED' });
    expect(forgeDeliveredStatus.status).toBe(403);

    const forgeDeliveredShip = await request(app)
      .patch(`/api/seller/orders/${deliveryOrderId}/shipment`)
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({ status: 'DELIVERED' });
    expect(forgeDeliveredShip.status).toBe(403);

    const validShip = await request(app)
      .patch(`/api/seller/orders/${deliveryOrderId}/shipment`)
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({
        status: 'IN_TRANSIT',
        carrier: 'HTEasy Express',
        trackingCode: 'HTE-SEC-001',
      });
    expect(validShip.status).toBe(200);
  });

  it('prevents cross-user access (Buyer B -> Order A; Seller B -> Order/Product A)', async () => {
    const buyerBReadOrder = await request(app)
      .get(`/api/orders/${deliveryOrderId}`)
      .set('Authorization', `Bearer ${otherBuyerToken}`);
    expect(buyerBReadOrder.status).toBe(403);

    const sellerBEditProd = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Authorization', `Bearer ${sellerBToken}`)
      .send({ priceCents: 1 });
    expect(sellerBEditProd.status).toBe(403);

    const sellerBUpdateOrder = await request(app)
      .patch(`/api/seller/orders/${deliveryOrderId}/shipment`)
      .set('Authorization', `Bearer ${sellerBToken}`)
      .send({ status: 'IN_TRANSIT' });
    expect(sellerBUpdateOrder.status).toBe(403);
  });

  it('confirms pickup only with valid code and never returns pickupCode to seller', async () => {
    await sendSignedWebhook(
      {
        externalId: pickupPaymentExternalId,
        event: 'payment.succeeded',
      },
      process.env.PAYMENT_WEBHOOK_SECRET || ''
    );

    const wrongCode = await request(app)
      .post(`/api/seller/orders/${pickupOrderId}/verify-pickup`)
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({ pickupCode: 'HTE-000000' });
    expect(wrongCode.status).toBe(400);

    const okPickup = await request(app)
      .post(`/api/seller/orders/${pickupOrderId}/verify-pickup`)
      .set('Authorization', `Bearer ${sellerAToken}`)
      .send({ pickupCode: realPickupCode });
    expect(okPickup.status).toBe(200);
    expect(okPickup.body.order.status).toBe('DELIVERED');
    expect(okPickup.body.order.pickupCode).toBeUndefined();
  });

  it('revokes access immediately when an account is deactivated even with an existing token', async () => {
    await prisma.user.update({
      where: { id: otherBuyerId },
      data: { isActive: false },
    });

    const res = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${otherBuyerToken}`);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_TOKEN');
  });
});