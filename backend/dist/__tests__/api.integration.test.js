"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const vitest_1 = require("vitest");
const supertest_1 = __importDefault(require("supertest"));
const app_1 = require("../app");
const prisma_1 = require("../lib/prisma");
(0, vitest_1.describe)('HTEasy API — Security, RBAC, and Purchase Flow', () => {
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
    (0, vitest_1.beforeAll)(async () => {
        process.env.PAYMENT_MODE = 'sandbox';
        if (!process.env.PAYMENT_WEBHOOK_SECRET) {
            process.env.PAYMENT_WEBHOOK_SECRET = 'hteasy-test-webhook-secret';
        }
        const category = await prisma_1.prisma.category.create({
            data: {
                name: `Test Category ${runId}`,
                slug: `test-category-${runId}`,
            },
        });
        categoryId = category.id;
    });
    (0, vitest_1.afterAll)(async () => {
        const userIds = [buyerId, otherBuyerId, sellerId].filter(Boolean);
        if (userIds.length > 0) {
            await prisma_1.prisma.order.deleteMany({ where: { buyerId: { in: userIds } } });
            await prisma_1.prisma.cart.deleteMany({ where: { userId: { in: userIds } } });
            await prisma_1.prisma.address.deleteMany({ where: { userId: { in: userIds } } });
        }
        if (sellerId) {
            await prisma_1.prisma.product.deleteMany({ where: { sellerId } });
        }
        if (categoryId) {
            await prisma_1.prisma.category.deleteMany({ where: { id: categoryId } });
        }
        if (userIds.length > 0) {
            await prisma_1.prisma.user.deleteMany({ where: { id: { in: userIds } } });
        }
        await prisma_1.prisma.$disconnect();
    });
    (0, vitest_1.it)('exposes security headers via helmet and returns 404 JSON on unknown routes', async () => {
        const health = await (0, supertest_1.default)(app_1.app).get('/api/health');
        (0, vitest_1.expect)(health.status).toBe(200);
        (0, vitest_1.expect)(health.headers['x-content-type-options']).toBe('nosniff');
        (0, vitest_1.expect)(health.headers['x-powered-by']).toBeUndefined();
        const missing = await (0, supertest_1.default)(app_1.app).get('/api/does-not-exist');
        (0, vitest_1.expect)(missing.status).toBe(404);
        (0, vitest_1.expect)(missing.body.code).toBe('ROUTE_NOT_FOUND');
    });
    (0, vitest_1.it)('blocks unauthenticated access to protected endpoints', async () => {
        const responses = await Promise.all([
            (0, supertest_1.default)(app_1.app).get('/api/profile'),
            (0, supertest_1.default)(app_1.app).get('/api/cart'),
            (0, supertest_1.default)(app_1.app).get('/api/orders'),
            (0, supertest_1.default)(app_1.app).get('/api/seller/stats'),
            (0, supertest_1.default)(app_1.app).get('/api/admin/overview'),
        ]);
        for (const res of responses) {
            (0, vitest_1.expect)(res.status).toBe(401);
        }
    });
    (0, vitest_1.it)('registers buyer and seller accounts and rejects invalid credentials', async () => {
        const buyerRes = await (0, supertest_1.default)(app_1.app).post('/api/auth/register').send({
            name: 'Test Buyer',
            email: buyerEmail,
            password: testPassword,
            role: 'BUYER',
        });
        (0, vitest_1.expect)(buyerRes.status).toBe(201);
        buyerToken = buyerRes.body.token;
        buyerId = buyerRes.body.user.id;
        const otherRes = await (0, supertest_1.default)(app_1.app).post('/api/auth/register').send({
            name: 'Other Buyer',
            email: otherBuyerEmail,
            password: testPassword,
            role: 'BUYER',
        });
        (0, vitest_1.expect)(otherRes.status).toBe(201);
        otherBuyerToken = otherRes.body.token;
        otherBuyerId = otherRes.body.user.id;
        const sellerRes = await (0, supertest_1.default)(app_1.app).post('/api/auth/register').send({
            name: 'Test Seller',
            email: sellerEmail,
            password: testPassword,
            role: 'SELLER',
        });
        (0, vitest_1.expect)(sellerRes.status).toBe(201);
        sellerToken = sellerRes.body.token;
        sellerId = sellerRes.body.user.id;
        const badLogin = await (0, supertest_1.default)(app_1.app).post('/api/auth/login').send({
            email: buyerEmail,
            password: 'WrongPassword999',
        });
        (0, vitest_1.expect)(badLogin.status).toBe(401);
        (0, vitest_1.expect)(badLogin.body.code).toBe('INVALID_CREDENTIALS');
    });
    (0, vitest_1.it)('enforces RBAC: buyers cannot access seller/admin routes and sellers cannot access admin routes', async () => {
        const buyerCreateProduct = await (0, supertest_1.default)(app_1.app)
            .post('/api/products')
            .set('Authorization', `Bearer ${buyerToken}`)
            .send({
            title: 'Unauthorized Product',
            description: 'Buyer should never be allowed to publish a product.',
            priceCents: 1000,
            stock: 5,
            categoryId,
        });
        (0, vitest_1.expect)(buyerCreateProduct.status).toBe(403);
        const buyerSellerStats = await (0, supertest_1.default)(app_1.app)
            .get('/api/seller/stats')
            .set('Authorization', `Bearer ${buyerToken}`);
        (0, vitest_1.expect)(buyerSellerStats.status).toBe(403);
        const sellerAdminOverview = await (0, supertest_1.default)(app_1.app)
            .get('/api/admin/overview')
            .set('Authorization', `Bearer ${sellerToken}`);
        (0, vitest_1.expect)(sellerAdminOverview.status).toBe(403);
    });
    (0, vitest_1.it)('runs full purchase flow: product creation, stock enforcement, order total, webhook payment, and refund', async () => {
        // 1. Vendedor cria produto de $25.00 com estoque 5
        const productRes = await (0, supertest_1.default)(app_1.app)
            .post('/api/products')
            .set('Authorization', `Bearer ${sellerToken}`)
            .send({
            title: `Test Headset ${runId}`,
            description: 'High quality bluetooth headset for automated testing.',
            priceCents: 2500,
            stock: 5,
            categoryId,
        });
        (0, vitest_1.expect)(productRes.status).toBe(201);
        productId = productRes.body.product.id;
        // 2. Comprador tenta adicionar acima do estoque -> erro 400
        const overStockRes = await (0, supertest_1.default)(app_1.app)
            .post('/api/cart/items')
            .set('Authorization', `Bearer ${buyerToken}`)
            .send({ productId, quantity: 6 });
        (0, vitest_1.expect)(overStockRes.status).toBe(400);
        (0, vitest_1.expect)(overStockRes.body.code).toBe('INSUFFICIENT_STOCK');
        // 3. Comprador adiciona 2 unidades ($50.00) ao carrinho
        const cartRes = await (0, supertest_1.default)(app_1.app)
            .post('/api/cart/items')
            .set('Authorization', `Bearer ${buyerToken}`)
            .send({ productId, quantity: 2 });
        (0, vitest_1.expect)(cartRes.status).toBe(201);
        (0, vitest_1.expect)(cartRes.body.subtotalCents).toBe(5000);
        (0, vitest_1.expect)(cartRes.body.shippingCents).toBe(0);
        // 4. Comprador finaliza pedido usando endereço salvo
        const addrRes = await (0, supertest_1.default)(app_1.app)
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
        (0, vitest_1.expect)(addrRes.status).toBe(201);
        const orderRes = await (0, supertest_1.default)(app_1.app)
            .post('/api/orders')
            .set('Authorization', `Bearer ${buyerToken}`)
            .send({
            addressId: addrRes.body.address.id,
            paymentProvider: 'STRIPE',
        });
        (0, vitest_1.expect)(orderRes.status).toBe(201);
        orderId = orderRes.body.order.id;
        paymentExternalId = orderRes.body.order.payment.externalId;
        (0, vitest_1.expect)(orderRes.body.order.totalCents).toBe(5000);
        (0, vitest_1.expect)(orderRes.body.order.shippingAddress).toContain('10 Rue Capois');
        // Confirma baixa de estoque (5 -> 3)
        const afterOrderProduct = await prisma_1.prisma.product.findUnique({
            where: { id: productId },
        });
        (0, vitest_1.expect)(afterOrderProduct?.stock).toBe(3);
        // 5. Outro comprador não pode visualizar o pedido alheio -> 403
        const snoopingRes = await (0, supertest_1.default)(app_1.app)
            .get(`/api/orders/${orderId}`)
            .set('Authorization', `Bearer ${otherBuyerToken}`);
        (0, vitest_1.expect)(snoopingRes.status).toBe(403);
        // 6. Webhook com segredo inválido -> 401
        const badWebhook = await (0, supertest_1.default)(app_1.app)
            .post('/api/payments/webhook/simulated')
            .set('x-webhook-secret', 'wrong-secret')
            .send({ externalId: paymentExternalId, event: 'payment.succeeded' });
        (0, vitest_1.expect)(badWebhook.status).toBe(401);
        // 7. Webhook válido confirma o pagamento -> pedido passa para PAID
        const validWebhook = await (0, supertest_1.default)(app_1.app)
            .post('/api/payments/webhook/simulated')
            .set('x-webhook-secret', process.env.PAYMENT_WEBHOOK_SECRET)
            .send({ externalId: paymentExternalId, event: 'payment.succeeded' });
        (0, vitest_1.expect)(validWebhook.status).toBe(200);
        (0, vitest_1.expect)(validWebhook.body.order.status).toBe('PAID');
        // 8. Reembolso cancela o pedido e devolve o estoque (3 -> 5)
        const refundRes = await (0, supertest_1.default)(app_1.app)
            .post(`/api/payments/${orderId}/simulate`)
            .set('Authorization', `Bearer ${buyerToken}`)
            .send({ event: 'payment.refunded' });
        (0, vitest_1.expect)(refundRes.status).toBe(200);
        (0, vitest_1.expect)(refundRes.body.order.status).toBe('CANCELLED');
        (0, vitest_1.expect)(refundRes.body.payment.status).toBe('REFUNDED');
        const restoredProduct = await prisma_1.prisma.product.findUnique({
            where: { id: productId },
        });
        (0, vitest_1.expect)(restoredProduct?.stock).toBe(5);
    });
});
