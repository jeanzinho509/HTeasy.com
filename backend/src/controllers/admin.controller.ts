import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { adminService } from '../services/admin.service';

const updateRoleSchema = z.object({
  role: z.enum(['BUYER', 'SELLER', 'ADMIN']),
});

const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
});

export const adminController = {
  async overview(_req: Request, res: Response, next: NextFunction) {
    try {
      const overview = await adminService.getOverview();
      return res.json({ overview });
    } catch (err) {
      return next(err);
    }
  },

  async listUsers(_req: Request, res: Response, next: NextFunction) {
    try {
      const users = await adminService.listUsers();
      return res.json({ users });
    } catch (err) {
      return next(err);
    }
  },

  async updateUserRole(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { role } = updateRoleSchema.parse(req.body);
      const user = await adminService.updateUserRole(id, req.user!.id, role);
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  },

  async listOrders(_req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await adminService.listOrders();
      return res.json({ orders });
    } catch (err) {
      return next(err);
    }
  },

  async updateOrderStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { status } = updateOrderStatusSchema.parse(req.body);
      const order = await adminService.updateOrderStatus(id, req.user!.id, status);
      return res.json({ order });
    } catch (err) {
      return next(err);
    }
  },
};