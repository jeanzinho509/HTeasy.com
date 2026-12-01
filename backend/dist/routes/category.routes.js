"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.categoryRoutes = void 0;
const express_1 = require("express");
const category_controller_1 = require("../controllers/category.controller");
const auth_1 = require("../middlewares/auth");
exports.categoryRoutes = (0, express_1.Router)();
exports.categoryRoutes.get('/', category_controller_1.categoryController.list);
exports.categoryRoutes.post('/', auth_1.requireAuth, (0, auth_1.requireRole)('ADMIN'), category_controller_1.categoryController.create);
