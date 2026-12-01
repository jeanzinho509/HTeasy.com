import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { cartService } from '../services/cart.service';

const addItemSchema = z.object({
  productId: z.string().uuid('Pwodwi a pa valid.'),
  quantity: z.number().int().min(1, 'Kantite a dwe omwen 1.').default(1),
});

const updateItemSchema = z.object({
  quantity: z.number().int().min(1, 'Kantite a dwe omwen 1.'),
});

export const cartController = {
  async show(req: Request, res: Response, next: NextFunction) {
    try {
      const cart = await cartService.getCart(req.user!.id);
      return res.json(cart);
    } catch (err) {
      return next(err);
    }
  },

  async addItem(req: Request, res: Response, next: NextFunction) {
    try {
      const { productId, quantity } = addItemSchema.parse(req.body);
      const cart = await cartService.addItem(req.user!.id, productId, quantity);
      return res.status(201).json(cart);
    } catch (err) {
      return next(err);
    }
  },

  async updateItem(req: Request, res: Response, next: NextFunction) {
    try {
      const itemId = String(req.params.itemId);
      const { quantity } = updateItemSchema.parse(req.body);
      const cart = await cartService.updateItem(req.user!.id, itemId, quantity);
      return res.json(cart);
    } catch (err) {
      return next(err);
    }
  },

  async removeItem(req: Request, res: Response, next: NextFunction) {
    try {
      const itemId = String(req.params.itemId);
      const cart = await cartService.removeItem(req.user!.id, itemId);
      return res.json(cart);
    } catch (err) {
      return next(err);
    }
  },

  async clear(req: Request, res: Response, next: NextFunction) {
    try {
      const cart = await cartService.clearCart(req.user!.id);
      return res.json(cart);
    } catch (err) {
      return next(err);
    }
  },
};