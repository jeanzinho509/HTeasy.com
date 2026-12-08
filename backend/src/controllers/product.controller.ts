import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { productService } from '../services/product.service';

const listQuerySchema = z.object({
  q: z.string().trim().optional(),
  category: z.string().trim().optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

const mediaItemSchema = z.union([
  z.string().url('URL medya a pa valid.'),
  z.object({
    url: z.string().url('URL medya a pa valid.'),
    mediaType: z.enum(['IMAGE', 'VIDEO']).optional(),
  }),
]);

const createProductSchema = z.object({
  title: z.string().trim().min(3, 'Tit pwodwi a dwe gen omwen 3 karaktè.'),
  description: z.string().trim().min(10, 'Deskripsyon an dwe gen omwen 10 karaktè.'),
  priceCents: z.number().int().positive('Pri a dwe yon nimewo pozitif.'),
  stock: z.number().int().min(0, 'Stòk la pa ka negatif.').default(0),
  categoryId: z.string().uuid('Kategori a pa valid.'),
  images: z.array(mediaItemSchema).max(8).optional(),
});

const updateProductSchema = createProductSchema.partial().extend({
  active: z.boolean().optional(),
});

export const productController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const query = listQuerySchema.parse(req.query);
      const result = await productService.list(query);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },

  async show(req: Request, res: Response, next: NextFunction) {
    try {
      const idOrSlug = String(req.params.idOrSlug);
      const product = await productService.findByIdOrSlug(idOrSlug);
      return res.json({ product });
    } catch (err) {
      return next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const data = createProductSchema.parse(req.body);
      const product = await productService.create(req.user!.id, data);
      return res.status(201).json({ product });
    } catch (err) {
      return next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const data = updateProductSchema.parse(req.body);
      const product = await productService.update(id, req.user!, data);
      return res.json({ product });
    } catch (err) {
      return next(err);
    }
  },

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      await productService.remove(id, req.user!);
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  },
};