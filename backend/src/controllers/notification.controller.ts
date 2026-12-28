import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { notificationService } from '../services/notification.service';

const pushTokenSchema = z.object({
  expoPushToken: z.string().trim().min(10).max(255).nullable(),
});

const unsubscribeTokenSchema = z.object({
  token: z.string().trim().min(10).max(256),
});

export const notificationController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 30;
      const result = await notificationService.listForUser(
        req.user!.id,
        Number.isFinite(limit) ? limit : 30
      );
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async markRead(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const notification = await notificationService.markAsRead(
        req.user!.id,
        id
      );
      return res.status(200).json({ notification });
    } catch (err) {
      return next(err);
    }
  },

  async markAllRead(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await notificationService.markAllAsRead(req.user!.id);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async registerPushToken(req: Request, res: Response, next: NextFunction) {
    try {
      const { expoPushToken } = pushTokenSchema.parse(req.body);
      const result = await notificationService.registerPushToken(
        req.user!.id,
        expoPushToken
      );
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async verifyUnsubscribe(req: Request, res: Response, next: NextFunction) {
    try {
      const rawToken = typeof req.query.token === 'string' ? req.query.token : '';
      const result = await notificationService.verifyUnsubscribe(rawToken);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },

  async unsubscribe(req: Request, res: Response, next: NextFunction) {
    try {
      const candidate =
        typeof (req.body as { token?: unknown } | undefined)?.token === 'string'
          ? (req.body as { token: string }).token
          : typeof req.query.token === 'string'
            ? req.query.token
            : '';
      const { token } = unsubscribeTokenSchema.parse({ token: candidate });
      const result = await notificationService.unsubscribe(token);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },
};