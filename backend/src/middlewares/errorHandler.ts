import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../lib/appError';
import { formatSafeErrorLog } from '../lib/logRedactor';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      code: err.code,
      message: err.message,
    });
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        code: 'FILE_TOO_LARGE',
        message: 'Fichye a twò gwo. Limit maksimòm lan se 25 MB',
      });
    }
    return res.status(400).json({
      code: 'UPLOAD_ERROR',
      message: 'Nou pa t ka telechaje imaj la.',
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Done yo pa valid. Tanpri verifye chan yo.',
      issues: err.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  console.error('[HTEasy Error]', formatSafeErrorLog(err, req));
  return res.status(500).json({
    code: 'INTERNAL_ERROR',
    message: 'Gen yon erè ki fèt sou sèvè a.',
  });
}