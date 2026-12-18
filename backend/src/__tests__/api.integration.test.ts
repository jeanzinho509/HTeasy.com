import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../lib/prisma';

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
    const userIds = [buyerId, otherBuyerId, sellerId].filter(Boolean);

    if (userIds.length > 0) {
      await prisma.order.deleteMany({ where: { buyerId: { in: userIds } } });
      await prisma.cart.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.address.deleteMany({ where: { userId: { in: userIds } } });
    }

    if (sellerId) {
      await prisma.product.deleteMany({ where: { sellerId } });
    }

    if (categoryId) {
      await prisma.category.deleteMany({ where: { id: categoryId } });
    }

    if (userIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }

    await prisma.$disconnect();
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

  it('registers buyer and seller accounts and rejects invalid credentials', async () => {
    const buyerRes = await request(app).post('/api/auth/register').send({
      name: 'Test Buyer',
      email: buyerEmail,
      password: testPassword,
      role: 'BUYER',

      
    });
    expect(buyerRes.status).toBe(201);
    buyerToken = buyerRes.body.token;
    buyerId = buyerRes.body.user.id;

    const otherRes = await request(app).post('/api/auth/register').send({
      name: 'Other Buyer',
      email: otherBuyerEmail,
      password: testPassword,
      role: 'BUYER',
    });
    expect(otherRes.status).toBe(201);
    otherBuyerToken = otherRes.body.token;
    otherBuyerId = otherRes.body.user.id;

    const sellerRes = await request(app).post('/api/auth/register').send({
      name: 'Test Seller',
      email: sellerEmail,
      password: testPassword,
      role: 'SELLER',
    });
    expect(sellerRes.status).toBe(201);
    sellerToken = sellerRes.body.token;
    sellerId = sellerRes.body.user.id;
    
    await prisma.user.update({
      where: { id: sellerId },
      data: { emailVerified: true },
    });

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
    // 1. Vendedor cria produto de $25.00 com estoque 5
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

    // 2. Comprador tenta adicionar acima do estoque -> erro 400
    const overStockRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ productId, quantity: 6 });
    expect(overStockRes.status).toBe(400);
    expect(overStockRes.body.code).toBe('INSUFFICIENT_STOCK');

    // 3. Comprador adiciona 2 unidades ($50.00) ao carrinho
    const cartRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ productId, quantity: 2 });
    expect(cartRes.status).toBe(201);
    expect(cartRes.body.subtotalCents).toBe(5000);
    expect(cartRes.body.shippingCents).toBe(0);

    // 4. Comprador finaliza pedido usando endereço salvo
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

    // Confirma baixa de estoque (5 -> 3)
    const afterOrderProduct = await prisma.product.findUnique({
      where: { id: productId },
    });
    expect(afterOrderProduct?.stock).toBe(3);

    // 5. Outro comprador não pode visualizar o pedido alheio -> 403
    const snoopingRes = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${otherBuyerToken}`);
    expect(snoopingRes.status).toBe(403);

    // 6. Webhook com segredo inválido -> 401
    const badWebhook = await request(app)
      .post('/api/payments/webhook/simulated')
      .set('x-webhook-secret', 'wrong-secret')
      .send({ externalId: paymentExternalId, event: 'payment.succeeded' });
    expect(badWebhook.status).toBe(401);

    // 7. Webhook válido confirma o pagamento -> pedido passa para PAID
    const validWebhook = await request(app)
      .post('/api/payments/webhook/simulated')
      .set('x-webhook-secret', process.env.PAYMENT_WEBHOOK_SECRET!)
      .send({ externalId: paymentExternalId, event: 'payment.succeeded' });
    expect(validWebhook.status).toBe(200);
    expect(validWebhook.body.order.status).toBe('PAID');

    // 8. Reembolso cancela o pedido e devolve o estoque (3 -> 5)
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