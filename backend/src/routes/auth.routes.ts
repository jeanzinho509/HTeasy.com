import { Router } from 'express';
import { authController } from '../controllers/auth.controller';
import { requireAuth } from '../middlewares/auth';

export const authRoutes = Router();

authRoutes.get('/csrf', authController.csrf);
authRoutes.post('/register', authController.register);
authRoutes.post('/login', authController.login);
authRoutes.post('/refresh', authController.refresh);
authRoutes.post('/logout', requireAuth, authController.logout);
authRoutes.get('/me', requireAuth, authController.me);

// 2FA (TOTP via Supabase Auth)
authRoutes.get('/mfa/factors', requireAuth, authController.listMfaFactors);
authRoutes.post('/mfa/enroll', requireAuth, authController.enrollMfa);
authRoutes.post('/mfa/verify', requireAuth, authController.verifyMfa);
authRoutes.delete(
  '/mfa/factors/:factorId',
  requireAuth,
  authController.unenrollMfa
);

authRoutes.post('/forgot-password', authController.forgotPassword);
authRoutes.post('/reset-password', authController.resetPassword);
authRoutes.post('/verify-email', authController.verifyEmail);
authRoutes.post('/resend-verification', authController.resendVerification);