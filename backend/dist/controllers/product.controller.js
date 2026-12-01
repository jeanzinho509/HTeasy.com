"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.productController = void 0;
const zod_1 = require("zod");
const product_service_1 = require("../services/product.service");
const listQuerySchema = zod_1.z.object({
    q: zod_1.z.string().trim().optional(),
    category: zod_1.z.string().trim().optional(),
    minPrice: zod_1.z.coerce.number().int().min(0).optional(),
    maxPrice: zod_1.z.coerce.number().int().min(0).optional(),
    sort: zod_1.z.enum(['newest', 'price_asc', 'price_desc']).optional(),
    page: zod_1.z.coerce.number().int().min(1).default(1),
    limit: zod_1.z.coerce.number().int().min(1).max(50).default(12),
});
const createProductSchema = zod_1.z.object({
    title: zod_1.z.string().trim().min(3, 'Tit pwodwi a dwe gen omwen 3 karaktè.'),
    description: zod_1.z.string().trim().min(10, 'Deskripsyon an dwe gen omwen 10 karaktè.'),
    priceCents: zod_1.z.number().int().positive('Pri a dwe yon nimewo pozitif.'),
    stock: zod_1.z.number().int().min(0, 'Stòk la pa ka negatif.').default(0),
    categoryId: zod_1.z.string().uuid('Kategori a pa valid.'),
    images: zod_1.z.array(zod_1.z.string().url('URL imaj la pa valid.')).max(6).optional(),
});
const updateProductSchema = createProductSchema.partial().extend({
    active: zod_1.z.boolean().optional(),
});
exports.productController = {
    async list(req, res, next) {
        try {
            const query = listQuerySchema.parse(req.query);
            const result = await product_service_1.productService.list(query);
            return res.json(result);
        }
        catch (err) {
            return next(err);
        }
    },
    async show(req, res, next) {
        try {
            const idOrSlug = String(req.params.idOrSlug);
            const product = await product_service_1.productService.findByIdOrSlug(idOrSlug);
            return res.json({ product });
        }
        catch (err) {
            return next(err);
        }
    },
    async create(req, res, next) {
        try {
            const data = createProductSchema.parse(req.body);
            const product = await product_service_1.productService.create(req.user.id, data);
            return res.status(201).json({ product });
        }
        catch (err) {
            return next(err);
        }
    },
    async update(req, res, next) {
        try {
            const id = String(req.params.id);
            const data = updateProductSchema.parse(req.body);
            const product = await product_service_1.productService.update(id, req.user, data);
            return res.json({ product });
        }
        catch (err) {
            return next(err);
        }
    },
    async remove(req, res, next) {
        try {
            const id = String(req.params.id);
            await product_service_1.productService.remove(id, req.user);
            return res.status(204).send();
        }
        catch (err) {
            return next(err);
        }
    },
};
