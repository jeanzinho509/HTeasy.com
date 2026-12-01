"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const prisma_1 = require("./lib/prisma");
const auth_routes_1 = require("./routes/auth.routes");
const category_routes_1 = require("./routes/category.routes");
const product_routes_1 = require("./routes/product.routes");
const cart_routes_1 = require("./routes/cart.routes");
const order_routes_1 = require("./routes/order.routes");
const seller_routes_1 = require("./routes/seller.routes");
const admin_routes_1 = require("./routes/admin.routes");
const payment_routes_1 = require("./routes/payment.routes");
const profile_routes_1 = require("./routes/profile.routes");
const upload_routes_1 = require("./routes/upload.routes");
const rateLimiter_1 = require("./middlewares/rateLimiter");
const errorHandler_1 = require("./middlewares/errorHandler");
exports.app = (0, express_1.default)();
exports.app.set('trust proxy', 1);
exports.app.use((0, helmet_1.default)({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
exports.app.use((0, cors_1.default)({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
}));
exports.app.use(express_1.default.json({ limit: '1mb' }));
exports.app.use('/uploads', express_1.default.static(upload_routes_1.uploadsDir));
exports.app.use('/api', rateLimiter_1.apiLimiter);
exports.app.use('/api/auth/login', rateLimiter_1.authLimiter);
exports.app.use('/api/auth/register', rateLimiter_1.authLimiter);
exports.app.get('/api/health', async (_req, res) => {
    try {
        await prisma_1.prisma.$queryRaw `SELECT 1`;
        res.json({ status: 'ok', database: 'connected' });
    }
    catch (error) {
        console.error('Erro na conexão com o banco:', error);
        res.status(500).json({ status: 'error', database: 'disconnected' });
    }
});
exports.app.use('/api/auth', auth_routes_1.authRoutes);
exports.app.use('/api/categories', category_routes_1.categoryRoutes);
exports.app.use('/api/products', product_routes_1.productRoutes);
exports.app.use('/api/cart', cart_routes_1.cartRoutes);
exports.app.use('/api/orders', order_routes_1.orderRoutes);
exports.app.use('/api/seller', seller_routes_1.sellerRoutes);
exports.app.use('/api/admin', admin_routes_1.adminRoutes);
exports.app.use('/api/payments', payment_routes_1.paymentRoutes);
exports.app.use('/api/profile', profile_routes_1.profileRoutes);
exports.app.use('/api/uploads', upload_routes_1.uploadRoutes);
exports.app.use('/api', (_req, res) => {
    res.status(404).json({
        code: 'ROUTE_NOT_FOUND',
        message: 'Resous ou chèche a pa egziste.',
    });
});
exports.app.use(errorHandler_1.errorHandler);
