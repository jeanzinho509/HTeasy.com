import crypto from 'node:crypto';
import type { Prisma, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { slugify } from '../lib/slugify';

type MediaInput =
  | string
  | {
      url: string;
      mediaType?: 'IMAGE' | 'VIDEO';
    };

function inferMediaType(url: string): 'IMAGE' | 'VIDEO' {
  const lower = url.toLowerCase();
  if (
    lower.includes('/video/upload/') ||
    /\.(mp4|mov|webm)(\?.*)?$/.test(lower)
  ) {
    return 'VIDEO';
  }
  return 'IMAGE';
}

function normalizeProductMedia(items: MediaInput[]) {
  return items.map((item, index) => {
    if (typeof item === 'string') {
      return {
        url: item,
        mediaType: inferMediaType(item),
        position: index,
      };
    }
    return {
      url: item.url,
      mediaType: item.mediaType ?? inferMediaType(item.url),
      position: index,
    };
  });
}

interface ListProductsQuery {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: 'newest' | 'price_asc' | 'price_desc';
  page: number;
  limit: number;
}

interface CreateProductInput {
  title: string;
  description: string;
  priceCents: number;
  stock: number;
  categoryId: string;
  images?: MediaInput[];
}

interface UpdateProductInput {
  title?: string;
  description?: string;
  priceCents?: number;
  stock?: number;
  active?: boolean;
  categoryId?: string;
 images?: MediaInput[];
}

const productInclude = {
  category: { select: { id: true, name: true, slug: true } },
  seller: { select: { id: true, name: true } },
  images: { orderBy: { position: 'asc' as const } },
};

export const productService = {
  async list(query: ListProductsQuery) {
    const where: Prisma.ProductWhereInput = { active: true };

    if (query.q) {
      where.OR = [
        { title: { contains: query.q, mode: 'insensitive' } },
        { description: { contains: query.q, mode: 'insensitive' } },
      ];
    }

    if (query.category) {
      where.category = { slug: query.category };
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      where.priceCents = {};
      if (query.minPrice !== undefined) where.priceCents.gte = query.minPrice;
      if (query.maxPrice !== undefined) where.priceCents.lte = query.maxPrice;
    }

    const orderBy: Prisma.ProductOrderByWithRelationInput =
      query.sort === 'price_asc'
        ? { priceCents: 'asc' }
        : query.sort === 'price_desc'
          ? { priceCents: 'desc' }
          : { createdAt: 'desc' };

    const skip = (query.page - 1) * query.limit;

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: productInclude,
      }),
      prisma.product.count({ where }),
    ]);

    const productIds = products.map((p) => p.id);
    const ratingGroups = productIds.length
      ? await prisma.review.groupBy({
          by: ['productId'],
          where: { productId: { in: productIds } },
          _avg: { rating: true },
          _count: { rating: true },
        })
      : [];

    const ratingMap = new Map(
      ratingGroups.map((g) => [
        g.productId,
        {
          ratingAverage: Number((g._avg.rating ?? 0).toFixed(1)),
          reviewCount: g._count.rating,
        },
      ])
    );

    const enrichedProducts = products.map((p) => ({
      ...p,
      ratingAverage: ratingMap.get(p.id)?.ratingAverage ?? 0,
      reviewCount: ratingMap.get(p.id)?.reviewCount ?? 0,
    }));

    return {
      products: enrichedProducts,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
    
    return {
      products,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  },

  async findByIdOrSlug(idOrSlug: string) {
    const product = await prisma.product.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      include: productInclude,
    });

    if (!product) {
      throw new AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
    }

    const ratingStats = await prisma.review.aggregate({
      where: { productId: product.id },
      _avg: { rating: true },
      _count: { rating: true },
    });

    return {
      ...product,
      ratingAverage: Number((ratingStats._avg.rating ?? 0).toFixed(1)),
      reviewCount: ratingStats._count.rating,
    };

    return product;
  },

  async create(sellerId: string, data: CreateProductInput) {
    const category = await prisma.category.findUnique({
      where: { id: data.categoryId },
    });

    if (!category) {
      throw new AppError('CATEGORY_NOT_FOUND', 'Kategori a pa jwenn.', 404);
    }

    const shortId = crypto.randomBytes(3).toString('hex');
    const slug = `${slugify(data.title)}-${shortId}`;

    return prisma.product.create({
      data: {
        title: data.title,
        slug,
        description: data.description,
        priceCents: data.priceCents,
        stock: data.stock,
        categoryId: data.categoryId,
        sellerId,
        images: data.images?.length
          ? {
              create: normalizeProductMedia(data.images),
            }
          : undefined,
      },
      include: productInclude,
    });
  },

  async update(
    productId: string,
    actor: { id: string; role: Role },
    data: UpdateProductInput
    
  ) {
    const existing = await prisma.product.findUnique({ where: { id: productId } });
    if (!existing) {
      throw new AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
    }

    if (existing.sellerId !== actor.id && actor.role !== 'ADMIN') {
      throw new AppError(
        'FORBIDDEN',
        'Ou pa gen pèmisyon pou modifye pwodwi sa a.',
        403
      );
    }

    if (data.categoryId) {
      const category = await prisma.category.findUnique({
        where: { id: data.categoryId },
      });
      if (!category) {
        throw new AppError('CATEGORY_NOT_FOUND', 'Kategori a pa jwenn.', 404);
      }
    }

    return prisma.product.update({
      where: { id: productId },
      data: {
        title: data.title,
        description: data.description,
        priceCents: data.priceCents,
        stock: data.stock,
        active: data.active,
        categoryId: data.categoryId,
        images: data.images
          ? {
              deleteMany: {},
              create: normalizeProductMedia(data.images),
            }
          : undefined,
      },
      include: productInclude,
    });
  },

  async remove(productId: string, actor: { id: string; role: Role }) {
    const existing = await prisma.product.findUnique({ where: { id: productId } });
    if (!existing) {
      throw new AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
    }

    if (existing.sellerId !== actor.id && actor.role !== 'ADMIN') {
      throw new AppError(
        'FORBIDDEN',
        'Ou pa gen pèmisyon pou efase pwodwi sa a.',
        403
      );
    }

    await prisma.product.delete({ where: { id: productId } });
  },
};