"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminController = void 0;
const zod_1 = require("zod");
const admin_service_1 = require("../services/admin.service");
const updateRoleSchema = zod_1.z.object({
    role: zod_1.z.enum(['BUYER', 'SELLER', 'ADMIN']),
});
const updateOrderStatusSchema = zod_1.z.object({
    status: zod_1.z.enum(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
});
exports.adminController = {
    async overview(_req, res, next) {
        try {
            const overview = await admin_service_1.adminService.getOverview();
            return res.json({ overview });
        }
        catch (err) {
            return next(err);
        }
    },
    async listUsers(_req, res, next) {
        try {
            const users = await admin_service_1.adminService.listUsers();
            return res.json({ users });
        }
        catch (err) {
            return next(err);
        }
    },
    async updateUserRole(req, res, next) {
        try {
            const id = String(req.params.id);
            const { role } = updateRoleSchema.parse(req.body);
            const user = await admin_service_1.adminService.updateUserRole(id, req.user.id, role);
            return res.json({ user });
        }
        catch (err) {
            return next(err);
        }
    },
    async listOrders(_req, res, next) {
        try {
            const orders = await admin_service_1.adminService.listOrders();
            return res.json({ orders });
        }
        catch (err) {
            return next(err);
        }
    },
    async updateOrderStatus(req, res, next) {
        try {
            const id = String(req.params.id);
            const { status } = updateOrderStatusSchema.parse(req.body);
            const order = await admin_service_1.adminService.updateOrderStatus(id, req.user.id, status);
            return res.json({ order });
        }
        catch (err) {
            return next(err);
        }
    },
};
