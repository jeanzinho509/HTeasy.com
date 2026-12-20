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


describe('HTEasy API — Security, RBAC, and Purchase Flow', () => {
  const runId = Date.now();
  const buyerEmail = `test.buyer.${runId}@hteasy.test`;
  const otherBuyerEmail = `test.other.${runId}@hteasy.test`;
  const sellerEmail = `test.seller.${runId}@hteasy.test`;
  const testPassword = 'Password123!';

  let buyerToken = '';
  let buyerId = '';
  let otherBuyerToken = '';
  let otherBuyerId = '';
  let sellerToken = '';
  let sellerId = '';
  let categoryId = '';
  let productId = '';
  let orderId = '';
  let paymentExternalId = '';

  beforeAll(async () => {
    process.env.PAYMENT_MODE = 'sandbox';
    if (!process.env.PAYMENT_WEBHOOK_SECRET) {
      process.env.PAYMENT_WEBHOOK_SECRET = 'hteasy-test-webhook-secret';
    }

    const category = await prisma.category.create({
      data: {
        name: `Test Category ${runId}`,
        slug: `test-category-${runId}`,
      },
    });
    categoryId = category.id;
  });

  afterAll(async () => {
    await cleanupTestUsers([buyerId, otherBuyerId, sellerId]);

    if (categoryId) {
      await prisma.category.deleteMany({ where: { id: categoryId } });
    }
  });

  it('exposes security headers via helmet and returns 404 JSON on unknown routes', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-powered-by']).toBeUndefined();

    const missing = await request(app).get('/api/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('ROUTE_NOT_FOUND');
  });

  it('blocks unauthenticated access to protected endpoints', async () => {
    const responses = await Promise.all([
      request(app).get('/api/profile'),
      request(app).get('/api/cart'),
      request(app).get('/api/orders'),
      request(app).get('/api/seller/stats'),
      request(app).get('/api/admin/overview'),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it('registers buyer accounts, approves seller with 2FA, and rejects invalid credentials', async () => {
    const buyerRes = await request(app).post('/api/auth/register').send({
      name: 'Test Buyer',
      email: buyerEmail,
      password: testPassword,
    });
    expect(buyerRes.status).toBe(201);
    expect(buyerRes.body.user.role).toBe('BUYER');
    buyerToken = buyerRes.body.token;
    buyerId = buyerRes.body.user.id;

    const otherRes = await request(app).post('/api/auth/register').send({
      name: 'Other Buyer',
      email: otherBuyerEmail,
      password: testPassword,
    });
    expect(otherRes.status).toBe(201);
    otherBuyerToken = otherRes.body.token;
    otherBuyerId = otherRes.body.user.id;

    const sellerRes = await request(app).post('/api/auth/register').send({
      name: 'Test Seller',
      email: sellerEmail,
      password: testPassword,
      wantsToSell: true,
    });
    expect(sellerRes.status).toBe(201);
    expect(sellerRes.body.user.role).toBe('BUYER');
    sellerId = sellerRes.body.user.id;

    // Aprova vendedor e ativa 2FA real (aal2)
    const promoted = await promoteUserWithMfa(
      sellerId,
      sellerRes.body.token,
      'SELLER'
    );
    sellerToken = promoted.token;

    const badLogin = await request(app).post('/api/auth/login').send({
      email: buyerEmail,
      password: 'WrongPassword999',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('enforces RBAC: buyers cannot access seller/admin routes and sellers cannot access admin routes', async () => {
    const buyerCreateProduct = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        title: 'Unauthorized Product',
        description: 'Buyer should never be allowed to publish a product.',
        priceCents: 1000,
        stock: 5,
        categoryId,
      });
    expect(buyerCreateProduct.status).toBe(403);

    const buyerSellerStats = await request(app)
      .get('/api/seller/stats')
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(buyerSellerStats.status).toBe(403);

    const sellerAdminOverview = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(sellerAdminOverview.status).toBe(403);
  });

  it('runs full purchase flow: product creation, stock enforcement, order total, webhook payment, and refund', async () => {
    const productRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        title: `Test Headset ${runId}`,
        description: 'High quality bluetooth headset for automated testing.',
        priceCents: 2500,
        stock: 5,
        categoryId,
      });
    expect(productRes.status).toBe(201);
    productId = productRes.body.product.id;

    const overStockRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ productId, quantity: 6 });
    expect(overStockRes.status).toBe(400);
    expect(overStockRes.body.code).toBe('INSUFFICIENT_STOCK');

    const cartRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ productId, quantity: 2 });
    expect(cartRes.status).toBe(201);
    expect(cartRes.body.subtotalCents).toBe(5000);
    expect(cartRes.body.shippingCents).toBe(0);

    const addrRes = await request(app)
      .post('/api/profile/addresses')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        label: 'Kay Test',
        recipientName: 'Test Buyer',
        street: '10 Rue Capois',
        city: 'Port-au-Prince',
        country: 'Haiti',
        type: 'HOME',
        isDefault: true,
      });
    expect(addrRes.status).toBe(201);

    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        addressId: addrRes.body.address.id,
        paymentProvider: 'STRIPE',
      });
    expect(orderRes.status).toBe(201);
    orderId = orderRes.body.order.id;
    paymentExternalId = orderRes.body.order.payment.externalId;
    expect(orderRes.body.order.totalCents).toBe(5000);
    expect(orderRes.body.order.shippingAddress).toContain('10 Rue Capois');

    const afterOrderProduct = await prisma.product.findUnique({
      where: { id: productId },
    });
    expect(afterOrderProduct?.stock).toBe(3);

    const snoopingRes = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${otherBuyerToken}`);
    expect(snoopingRes.status).toBe(403);

    const badWebhook = await sendSignedWebhook(
      { externalId: paymentExternalId, event: 'payment.succeeded' },
      'wrong-secret'
    );
    expect(badWebhook.status).toBe(401);

    const validWebhook = await sendSignedWebhook(
      { externalId: paymentExternalId, event: 'payment.succeeded' },
      process.env.PAYMENT_WEBHOOK_SECRET!
    );
    expect(validWebhook.status).toBe(200);
    expect(validWebhook.body.order.status).toBe('PAID');

    const refundRes = await request(app)
      .post(`/api/payments/${orderId}/simulate`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ event: 'payment.refunded' });
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.order.status).toBe('CANCELLED');
    expect(refundRes.body.payment.status).toBe('REFUNDED');

    const restoredProduct = await prisma.product.findUnique({
      where: { id: productId },
    });
    expect(restoredProduct?.stock).toBe(5);
  });
});