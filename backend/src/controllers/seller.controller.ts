import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { sellerService } from '../services/seller.service';

const updateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
});

const updateShipmentSchema = z.object({
  carrier: z.string().trim().max(80).optional(),
  trackingCode: z.string().trim().max(100).optional(),
  status: z.enum([
    'PREPARING',
    'IN_TRANSIT',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'RETURNED',
  ]),
  estimatedDelivery: z.string().datetime().optional(),
});

  const verifyPickupSchema = z.object({
    pickupCode: z
      .string()
      .trim()
      .min(4, 'Antre kòd retrè a.')
      .max(20, 'Kòd retrè a pa valid.'),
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

  async verifyPickup(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const { pickupCode } = verifyPickupSchema.parse(req.body);
      const result = await sellerService.verifyPickup(id, req.user!, pickupCode);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async updateShipment(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const data = updateShipmentSchema.parse(req.body);
      const shipment = await sellerService.updateShipment(id, req.user!, data);
      return res.json({ shipment });
    } catch (err) {
      return next(err);
    }
  },
  
};