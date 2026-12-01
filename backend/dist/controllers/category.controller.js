"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.categoryController = void 0;
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const appError_1 = require("../lib/appError");
const slugify_1 = require("../lib/slugify");
const createCategorySchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2, 'Non kategori a dwe gen omwen 2 karaktè.'),
    slug: zod_1.z.string().trim().min(2).optional(),
});
exports.categoryController = {
    async list(_req, res, next) {
        try {
            const categories = await prisma_1.prisma.category.findMany({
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
        }
        catch (err) {
            return next(err);
        }
    },
    async create(req, res, next) {
        try {
            const data = createCategorySchema.parse(req.body);
            const slug = (0, slugify_1.slugify)(data.slug || data.name);
            const existing = await prisma_1.prisma.category.findUnique({ where: { slug } });
            if (existing) {
                throw new appError_1.AppError('CATEGORY_ALREADY_EXISTS', 'Gen yon kategori ki deja egziste ak non sa a.', 409);
            }
            const category = await prisma_1.prisma.category.create({
                data: { name: data.name, slug },
            });
            return res.status(201).json({ category });
        }
        catch (err) {
            return next(err);
        }
    },
};
