import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { slugify } from '../lib/slugify';
import { withRlsContext } from '../lib/rls';

const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'Non kategori a dwe gen omwen 2 karaktè.'),
  slug: z.string().trim().min(2).optional(),
});

export const categoryController = {
  async list(_req: Request, res: Response, next: NextFunction) {
    try {
      const categories = await prisma.category.findMany({
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: {
              products: { where: { active: true } },
            },
          },
        },
      });

      return res.json({ categories });
    } catch (err) {
      return next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const data = createCategorySchema.parse(req.body);
      const slug = slugify(data.slug || data.name);

      const category = await withRlsContext(
        { userId: req.user!.id, role: req.user!.role },
        async (tx) => {
          const existing = await tx.category.findUnique({ where: { slug } });
          if (existing) {
            throw new AppError(
              'CATEGORY_ALREADY_EXISTS',
              'Gen yon kategori ki deja egziste ak non sa a.',
              409
            );
          }

          return tx.category.create({
            data: { name: data.name, slug },
          });
        }
      );

      return res.status(201).json({ category });
    } catch (err) {
      return next(err);
    }
  },
};