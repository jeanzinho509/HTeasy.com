import { Router } from 'express';
import { profileController } from '../controllers/profile.controller';
import { requireAuth } from '../middlewares/auth';
import {
  accountActionLimiter,
  recipientMessageLimiter,
  recipientTargetLimiter,
} from '../middlewares/rateLimiter';

export const profileRoutes = Router();

profileRoutes.use(requireAuth);

profileRoutes.get('/', profileController.show);
profileRoutes.patch('/', profileController.update);

profileRoutes.get('/addresses', profileController.listAddresses);
profileRoutes.post('/addresses', profileController.createAddress);
profileRoutes.patch('/addresses/:id', profileController.updateAddress);
profileRoutes.patch('/addresses/:id/default', profileController.setDefaultAddress);
profileRoutes.delete('/addresses/:id', profileController.deleteAddress);

profileRoutes.patch('/security', profileController.updateSecurity);
profileRoutes.post('/security/password', profileController.changePassword);
profileRoutes.post(
  '/security/contact-change/request',
  accountActionLimiter,
  recipientMessageLimiter,
  recipientTargetLimiter,
  profileController.requestContactChange
);
profileRoutes.post(
  '/security/contact-change/confirm',
  accountActionLimiter,
  recipientMessageLimiter,
  profileController.confirmContactChange
);


profileRoutes.patch('/privacy', profileController.updatePrivacy);
profileRoutes.get('/export', accountActionLimiter, profileController.exportData);
profileRoutes.get(
  '/privacy/export',
  accountActionLimiter,
  profileController.exportData
);
profileRoutes.post(
  '/privacy/deactivate',
  accountActionLimiter,
  profileController.deactivate
);