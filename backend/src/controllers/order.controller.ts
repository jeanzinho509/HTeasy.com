import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { orderService } from '../services/order.service';

const createOrderSchema = z.object({
  addressId: z.string().uuid('Adrès la pa valid.').optional(),
  shippingAddress: z
    .string()
    .trim()
    .min(5, 'Antre yon adrès livrezon ki valid (omwen 5 karaktè).')
    .max(300, 'Adrès livrezon an twò long.')
    .optional(),
  paymentProvider: z.enum(['STRIPE', 'PAYPAL', 'CASHAPP']).optional(),
});

export const orderController = {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const data = createOrderSchema.parse(req.body);
      const order = await orderService.createFromCart(req.user!.id, data);
      return res.status(201).json({ order });
    } catch (err) {
      return next(err);
    }
  },

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await orderService.listByBuyer(req.user!.id);
      return res.json({ orders });
    } catch (err) {
      return next(err);
    }
  },

  async show(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const order = await orderService.findById(id, req.user!);
      return res.json({ order });
    } catch (err) {
      return next(err);
    }
  },
};