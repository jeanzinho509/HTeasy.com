import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { productService } from '../services/product.service';
import { assertAllowedMediaUrl } from '../lib/mediaUrlValidator';

const listQuerySchema = z.object({
  q: z.string().trim().optional(),
  category: z.string().trim().optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

const rawMediaUrlSchema = z
  .string()
  .trim()
  .min(1, 'URL medya a pa valid.');

const mediaItemSchema = z.union([
  rawMediaUrlSchema,
  z.object({
    url: rawMediaUrlSchema,
    mediaType: z.enum(['IMAGE', 'VIDEO']).optional(),
  }),
]);

const createProductSchema = z.object({
  title: z.string().trim().min(3, 'Tit pwodwi a dwe gen omwen 3 karaktè.'),
  description: z
    .string()
    .trim()
    .min(10, 'Deskripsyon an dwe gen omwen 10 karaktè.'),
  priceCents: z.number().int().positive('Pri a dwe yon nimewo pozitif.'),
  stock: z.number().int().min(0, 'Stòk la pa ka negatif.').default(0),
  categoryId: z.string().uuid('Kategori a pa valid.'),
  imageUrl: rawMediaUrlSchema.optional(),
  images: z.array(mediaItemSchema).max(8).optional(),
});

const updateProductSchema = createProductSchema.partial().extend({
  active: z.boolean().optional(),
});

function sanitizeProductMediaInput<
  T extends {
    imageUrl?: string;
    images?: Array<string | { url: string; mediaType?: 'IMAGE' | 'VIDEO' }>;
  },
>(data: T): Omit<T, 'imageUrl'> {
  const { imageUrl, images, ...rest } = data;
  const validatedImages: Array<
    string | { url: string; mediaType?: 'IMAGE' | 'VIDEO' }
  > = [];

  if (imageUrl !== undefined) {
    validatedImages.push(assertAllowedMediaUrl(imageUrl));
  }

  if (images !== undefined) {
    for (const item of images) {
      if (typeof item === 'string') {
        validatedImages.push(assertAllowedMediaUrl(item));
      } else {
        validatedImages.push({
          ...item,
          url: assertAllowedMediaUrl(item.url),
        });
      }
    }
  }

  return {
    ...rest,
    ...(images !== undefined || imageUrl !== undefined
      ? { images: validatedImages }
      : {}),
  } as Omit<T, 'imageUrl'>;
}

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
      const parsed = createProductSchema.parse(req.body);
      const data = sanitizeProductMediaInput(parsed);
      const product = await productService.create(req.user!.id, data);
      return res.status(201).json({ product });
    } catch (err) {
      return next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const parsed = updateProductSchema.parse(req.body);
      const data = sanitizeProductMediaInput(parsed);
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