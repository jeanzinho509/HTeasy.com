"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.productService = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const prisma_1 = require("../lib/prisma");
const appError_1 = require("../lib/appError");
const slugify_1 = require("../lib/slugify");
const productInclude = {
    category: { select: { id: true, name: true, slug: true } },
    seller: { select: { id: true, name: true } },
    images: { orderBy: { position: 'asc' } },
};
exports.productService = {
    async list(query) {
        const where = { active: true };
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
            if (query.minPrice !== undefined)
                where.priceCents.gte = query.minPrice;
            if (query.maxPrice !== undefined)
                where.priceCents.lte = query.maxPrice;
        }
        const orderBy = query.sort === 'price_asc'
            ? { priceCents: 'asc' }
            : query.sort === 'price_desc'
                ? { priceCents: 'desc' }
                : { createdAt: 'desc' };
        const skip = (query.page - 1) * query.limit;
        const [products, total] = await Promise.all([
            prisma_1.prisma.product.findMany({
                where,
                orderBy,
                skip,
                take: query.limit,
                include: productInclude,
            }),
            prisma_1.prisma.product.count({ where }),
        ]);
        const productIds = products.map((p) => p.id);
        const ratingGroups = productIds.length
            ? await prisma_1.prisma.review.groupBy({
                by: ['productId'],
                where: { productId: { in: productIds } },
                _avg: { rating: true },
                _count: { rating: true },
            })
            : [];
        const ratingMap = new Map(ratingGroups.map((g) => [
            g.productId,
            {
                ratingAverage: Number((g._avg.rating ?? 0).toFixed(1)),
                reviewCount: g._count.rating,
            },
        ]));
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
    async findByIdOrSlug(idOrSlug) {
        const product = await prisma_1.prisma.product.findFirst({
            where: {
                OR: [{ id: idOrSlug }, { slug: idOrSlug }],
            },
            include: productInclude,
        });
        if (!product) {
            throw new appError_1.AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
        }
        const ratingStats = await prisma_1.prisma.review.aggregate({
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
    async create(sellerId, data) {
        const category = await prisma_1.prisma.category.findUnique({
            where: { id: data.categoryId },
        });
        if (!category) {
            throw new appError_1.AppError('CATEGORY_NOT_FOUND', 'Kategori a pa jwenn.', 404);
        }
        const shortId = node_crypto_1.default.randomBytes(3).toString('hex');
        const slug = `${(0, slugify_1.slugify)(data.title)}-${shortId}`;
        return prisma_1.prisma.product.create({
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
                        create: data.images.map((url, index) => ({
                            url,
                            position: index,
                        })),
                    }
                    : undefined,
            },
            include: productInclude,
        });
    },
    async update(productId, actor, data) {
        const existing = await prisma_1.prisma.product.findUnique({ where: { id: productId } });
        if (!existing) {
            throw new appError_1.AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
        }
        if (existing.sellerId !== actor.id && actor.role !== 'ADMIN') {
            throw new appError_1.AppError('FORBIDDEN', 'Ou pa gen pèmisyon pou modifye pwodwi sa a.', 403);
        }
        if (data.categoryId) {
            const category = await prisma_1.prisma.category.findUnique({
                where: { id: data.categoryId },
            });
            if (!category) {
                throw new appError_1.AppError('CATEGORY_NOT_FOUND', 'Kategori a pa jwenn.', 404);
            }
        }
        return prisma_1.prisma.product.update({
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
                        create: data.images.map((url, index) => ({
                            url,
                            position: index,
                        })),
                    }
                    : undefined,
            },
            include: productInclude,
        });
    },
    async remove(productId, actor) {
        const existing = await prisma_1.prisma.product.findUnique({ where: { id: productId } });
        if (!existing) {
            throw new appError_1.AppError('PRODUCT_NOT_FOUND', 'Pwodwi a pa jwenn.', 404);
        }
        if (existing.sellerId !== actor.id && actor.role !== 'ADMIN') {
            throw new appError_1.AppError('FORBIDDEN', 'Ou pa gen pèmisyon pou efase pwodwi sa a.', 403);
        }
        await prisma_1.prisma.product.delete({ where: { id: productId } });
    },
};
