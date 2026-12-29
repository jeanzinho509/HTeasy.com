import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { prisma } from './lib/prisma';
import { authRoutes } from './routes/auth.routes';
import { categoryRoutes } from './routes/category.routes';
import { productRoutes } from './routes/product.routes';
import { cartRoutes } from './routes/cart.routes';
import { orderRoutes } from './routes/order.routes';
import { sellerRoutes } from './routes/seller.routes';
import { adminRoutes } from './routes/admin.routes';
import { paymentRoutes } from './routes/payment.routes';
import { profileRoutes } from './routes/profile.routes';
import { uploadRoutes, uploadsDir } from './routes/upload.routes';
import { notificationRoutes } from './routes/notification.routes';
import { couponRoutes } from './routes/coupon.routes';
import { sellerApplicationRoutes } from './routes/sellerApplication.routes';
import { refundRoutes } from './routes/refund.routes';
import { apiLimiter, authLimiter, checkoutLimiter } from './middlewares/rateLimiter';
import { requireCsrf } from './middlewares/csrf';
import { errorHandler } from './middlewares/errorHandler';
import { AppError } from './lib/appError';
import { redactForLog } from './lib/logRedactor';

export const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    frameguard: { action: 'deny' },
    hsts:
      process.env.NODE_ENV === 'production'
        ? {
            maxAge: 31536000,
            includeSubDomains: true,
            preload: true,
          }
        : false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

function getAllowedOrigins(): string[] {
  const configured = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (process.env.FRONTEND_URL) {
    configured.push(process.env.FRONTEND_URL.trim().replace(/\/+$/, ''));
  }

  if (process.env.NODE_ENV !== 'production') {
    configured.push('http://localhost:5173', 'http://127.0.0.1:5173');
  }

  return Array.from(new Set(configured));
}

const allowedOrigins = getAllowedOrigins();

app.use(
  cors({
    origin(origin, callback) {
      // Requisições sem Origin (app mobile nativo, healthcheck, webhooks)
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(normalized)) {
        callback(null, true);
        return;
      }
      callback(
        new AppError('CORS_NOT_ALLOWED', 'Orijin sa a pa otorize.', 403)
      );
    },
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-CSRF-Token',
      'Idempotency-Key',
      'X-Captcha-Token',
    ],
  })
);

app.use(cookieParser());
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);
if (process.env.NODE_ENV !== 'production') {
  app.use(
    '/uploads',
    express.static(uploadsDir, {
      dotfiles: 'ignore',
      index: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    })
  );
}

app.use('/api', apiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/reset-password', authLimiter);
app.use('/api/auth/verify-email', authLimiter);
app.use('/api/auth/resend-verification', authLimiter);
app.use('/api/auth/mfa/verify', authLimiter);
app.use('/api/profile/security/password', authLimiter);
app.use('/api/profile/security/contact-change/request', authLimiter);
app.use('/api/profile/security/contact-change/confirm', authLimiter);
app.use('/api/orders', checkoutLimiter);
app.use('/api/payments', checkoutLimiter);
app.use('/api/refunds', checkoutLimiter);
app.use('/api/seller/withdrawals', checkoutLimiter);
app.use('/api/seller/payout-accounts', authLimiter);
app.use('/api', requireCsrf);

app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    console.error('[HTEasy Health] Database connection error:', redactForLog(error));
    res.status(500).json({ status: 'error', database: 'disconnected' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/seller', sellerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/refunds', refundRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/seller-applications', sellerApplicationRoutes);
app.use((_req, res) => {
  res.status(404).json({
    code: 'ROUTE_NOT_FOUND',
    message: 'Resous ou chèche a pa egziste.',
  });
});

app.use(errorHandler);