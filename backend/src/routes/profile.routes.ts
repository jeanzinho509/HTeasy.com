import { Router } from 'express';
import { profileController } from '../controllers/profile.controller';
import { requireAuth } from '../middlewares/auth';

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
  profileController.requestContactChange
);
profileRoutes.post(
  '/security/contact-change/confirm',
  profileController.confirmContactChange
);


profileRoutes.patch('/privacy', profileController.updatePrivacy);
profileRoutes.get('/privacy/export', profileController.exportData);
profileRoutes.post('/privacy/deactivate', profileController.deactivate);