import rateLimit from 'express-rate-limit';

const isTestEnv = process.env.NODE_ENV === 'test';

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTestEnv,
  message: {
    code: 'TOO_MANY_REQUESTS',
    message: 'Ou voye twòp demann. Tanpri tann kèk minit anvan ou eseye ankò.',
  },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTestEnv,
  message: {
    code: 'TOO_MANY_AUTH_ATTEMPTS',
    message:
      'Twòp tantativ koneksyon. Tanpri tann 15 minit anvan ou eseye ankò.',
  },
});