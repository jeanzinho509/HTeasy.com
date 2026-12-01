"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentRoutes = void 0;
const express_1 = require("express");
const payment_controller_1 = require("../controllers/payment.controller");
const auth_1 = require("../middlewares/auth");
exports.paymentRoutes = (0, express_1.Router)();
exports.paymentRoutes.post('/webhook/simulated', payment_controller_1.paymentController.simulatedWebhook);
exports.paymentRoutes.post('/:orderId/simulate', auth_1.requireAuth, payment_controller_1.paymentController.simulate);
