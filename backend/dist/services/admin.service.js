"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminService = void 0;
const prisma_1 = require("../lib/prisma");
const appError_1 = require("../lib/appError");
const seller_service_1 = require("./seller.service");
exports.adminService = {
    async getOverview() {
        const [totalUsers, totalSellers, totalProducts, totalCategories, totalOrders, revenueAgg,] = await Promise.all([
            prisma_1.prisma.user.count(),
            prisma_1.prisma.user.count({ where: { role: 'SELLER' } }),
            prisma_1.prisma.product.count(),
            prisma_1.prisma.category.count(),
            prisma_1.prisma.order.count(),
            prisma_1.prisma.order.aggregate({
                where: { status: { not: 'CANCELLED' } },
                _sum: { totalCents: true, platformFeeCents: true }
            }),
        ]);
        return {
            totalUsers,
            totalSellers,
            totalProducts,
            totalCategories,
            totalOrders,
            totalRevenueCents: revenueAgg._sum.totalCents ?? 0,
            totalPlatformFeesCents: revenueAgg._sum.platformFeeCents ?? 0,
        };
    },
    async listUsers() {
        return prisma_1.prisma.user.findMany({
            orderBy: { createdAt: 'desc' },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true,
                _count: {
                    select: {
                        products: true,
                        orders: true,
                    },
                },
            },
        });
    },
    async updateUserRole(targetUserId, actorId, role) {
        if (targetUserId === actorId && role !== 'ADMIN') {
            throw new appError_1.AppError('CANNOT_DEMOTE_SELF', 'Ou pa ka retire wòl administratè sou pwòp kont ou.', 400);
        }
        const existing = await prisma_1.prisma.user.findUnique({
            where: { id: targetUserId },
        });
        if (!existing) {
            throw new appError_1.AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
        }
        return prisma_1.prisma.user.update({
            where: { id: targetUserId },
            data: { role },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true,
            },
        });
    },
    async listOrders() {
        return prisma_1.prisma.order.findMany({
            orderBy: { createdAt: 'desc' },
            include: {
                buyer: {
                    select: { id: true, name: true, email: true },
                },
                items: {
                    include: {
                        product: {
                            select: {
                                id: true,
                                title: true,
                                slug: true,
                                payment: true,
                                shipment: true,
                                seller: { select: { id: true, name: true } },
                            },
                        },
                    },
                },
            },
        });
    },
    async updateOrderStatus(orderId, actorId, status) {
        return seller_service_1.sellerService.updateOrderStatus(orderId, { id: actorId, role: 'ADMIN' }, status);
    },
};
