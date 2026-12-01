import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { sellerService } from '../services/seller.service';

const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
});

export const sellerController = {
  async stats(req: Request, res: Response, next: NextFunction) {
    try {
      const stats = await sellerService.getStats(req.user!.id);
      return res.json({ stats });
    } catch (err) {
      return next(err);
    }
  },

  async listProducts(req: Request, res: Response, next: NextFunction) {
    try {
      const products = await sellerService.listProducts(req.user!.id);
      return res.json({ products });
    } catch (err) {
      return next(err);
    }
  },

  async listOrders(req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await sellerService.listOrders(req.user!.id);
      return res.json({ orders });
    } catch (err) {
      return next(err);
    }
  },

  async updateOrderStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { status } = updateOrderStatusSchema.parse(req.body);
      const order = await sellerService.updateOrderStatus(id, req.user!, status);
      return res.json({ order });
    } catch (err) {
      return next(err);
    }
  },
};