import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import * as supabaseLib from '../lib/supabase';
import { detectImageMagicBytes } from '../lib/mediaProcessor';
import { isAllowedMediaUrl } from '../lib/mediaUrlValidator';
import { createSignedLocalDocumentToken } from '../lib/privateDocumentToken';
import { privateDocsDir, uploadsDir } from '../routes/upload.routes';
import { productService } from '../services/product.service';
import { profileService } from '../services/profile.service';

const originalEnv = { ...process.env };
const createdFiles: string[] = [];

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, originalEnv);
}

function makeFakeJwt(aal: 'aal1' | 'aal2' = 'aal2'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'supa-user', aal, exp: Math.floor(Date.now() / 1000) + 3600 })
  ).toString('base64url');
  return `${header}.${payload}.fakesig`;
}

function mockAuthenticatedUser(user: {
  id: string;
  supabaseUserId: string;
  role: 'BUYER' | 'SELLER' | 'ADMIN';
  emailVerified?: boolean;
  twoFactorEnabled?: boolean;
}) {
  vi.spyOn(supabaseLib, 'getSupabaseAdmin').mockReturnValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: user.supabaseUserId } },
        error: null,
      }),
    },
  } as never);

  vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
    id: user.id,
    supabaseUserId: user.supabaseUserId,
    role: user.role,
    isActive: true,
    emailVerified: user.emailVerified ?? true,
    twoFactorEnabled: user.twoFactorEnabled ?? true,
  } as never);
}

describe('Security Block 5 - Secure Uploads, Magic Bytes, Sharp WebP/EXIF, Media URL Allowlist & Private Signed Documents', () => {
  beforeEach(() => {
    restoreEnv();
    process.env.NODE_ENV = 'test';
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
    delete process.env.MEDIA_ALLOWED_ORIGINS;
    delete process.env.MALWARE_SCANNER_URL;
    delete process.env.MALWARE_SCANNER_REQUIRED;
    process.env.PRIVATE_DOC_SIGNING_SECRET = 'block5-test-signing-secret';

    // Encaminha transações RLS de teste diretamente para o client prisma espionado
    vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
      if (typeof fn === 'function') {
        return fn({
          ...prisma,
          $executeRaw: vi.fn().mockResolvedValue(1),
        });
      }
      return Promise.all(fn as Promise<unknown>[]);
    }) as never);
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as never);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    restoreEnv();
    while (createdFiles.length > 0) {
      const target = createdFiles.pop()!;
      await fs.promises.unlink(target).catch(() => {});
    }
  });

  describe('1. Magic Bytes Validation (Blocking Disguised Files)', () => {
    it('blocks PHP, HTML, and SVG files disguised as .jpg with image/jpeg Content-Type', async () => {
      mockAuthenticatedUser({
        id: 'seller-1',
        supabaseUserId: 'supa-seller-1',
        role: 'SELLER',
      });
      const token = makeFakeJwt('aal2');

      const payloads = [
        { name: 'shell.jpg', content: Buffer.from('<?php system($_GET["c"]); ?>') },
        {
          name: 'xss.jpg',
          content: Buffer.from('<html><body><script>alert(1)</script></body></html>'),
        },
        {
          name: 'vector.jpg',
          content: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'),
        },
      ];

      for (const item of payloads) {
        const res = await request(app)
          .post('/api/uploads')
          .set('Authorization', `Bearer ${token}`)
          .attach('image', item.content, {
            filename: item.name,
            contentType: 'image/jpeg',
          });

        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_FILE_TYPE');
      }
    });
  });

  describe('2. Server-side Sharp Reprocessing, EXIF Stripping, 3G WebP Variants & Video Compatibility', () => {
    it('reprocesses valid JPEG with EXIF into stripped WebP thumb/list/detail variants with server UUID and anti-execution static headers', async () => {
      mockAuthenticatedUser({
        id: 'seller-2',
        supabaseUserId: 'supa-seller-2',
        role: 'SELLER',
      });
      const token = makeFakeJwt('aal2');

      // Gera JPEG real 1400x900 com EXIF sensível embutido
      const jpegWithExif = await sharp({
        create: {
          width: 1400,
          height: 900,
          channels: 3,
          background: { r: 22, g: 101, b: 192 },
        },
      })
        .withExif({
          IFD0: {
            ImageDescription: 'SECRET_EXIF_GPS_COORD',
            Artist: 'SecretCameraOwner',
          },
        })
        .jpeg({ quality: 92 })
        .toBuffer();

      expect(jpegWithExif.toString('latin1')).toContain('SECRET_EXIF_GPS_COORD');

      const res = await request(app)
        .post('/api/uploads')
        .set('Authorization', `Bearer ${token}`)
        .attach('image', jpegWithExif, {
          filename: 'my-secret-original-name.jpg',
          contentType: 'image/jpeg',
        });

      expect(res.status).toBe(201);
      expect(res.body.storage).toBe('local');
      expect(res.body.mediaType).toBe('IMAGE');
      expect(res.body.format).toBe('webp');
      expect(res.body.width).toBeLessThanOrEqual(1200);
      expect(res.body.bytes).toBeLessThanOrEqual(300 * 1024);
      expect(res.body.url).toBe(res.body.variants.detail);
      expect(res.body.url).not.toContain('my-secret-original-name');
      expect(res.body.variants.list).toMatch(/-list\.webp$/);
      expect(res.body.variants.thumb).toMatch(/-thumb\.webp$/);

      const detailName = path.basename(new URL(res.body.variants.detail).pathname);
      const listName = path.basename(new URL(res.body.variants.list).pathname);
      const thumbName = path.basename(new URL(res.body.variants.thumb).pathname);
      const detailPath = path.join(uploadsDir, detailName);
      const listPath = path.join(uploadsDir, listName);
      const thumbPath = path.join(uploadsDir, thumbName);
      createdFiles.push(detailPath, listPath, thumbPath);

      const detailBuf = await fs.promises.readFile(detailPath);
      const listBuf = await fs.promises.readFile(listPath);
      const thumbBuf = await fs.promises.readFile(thumbPath);

      // Magic bytes reais WebP + zero EXIF + orçamento de peso 3G
      expect(detectImageMagicBytes(detailBuf)).toBe('webp');
      expect(detailBuf.toString('latin1')).not.toContain('SECRET_EXIF_GPS_COORD');
      expect(detailBuf.toString('latin1')).not.toContain('SecretCameraOwner');

      const detailMeta = await sharp(detailBuf).metadata();
      const listMeta = await sharp(listBuf).metadata();
      const thumbMeta = await sharp(thumbBuf).metadata();
      expect(detailMeta.format).toBe('webp');
      expect(detailMeta.exif).toBeUndefined();
      expect(listMeta.width).toBeLessThanOrEqual(640);
      expect(listBuf.length).toBeLessThanOrEqual(100 * 1024);
      expect(thumbMeta.width).toBeLessThanOrEqual(320);

      // Verifica cabeçalhos anti-execução ao servir /uploads em dev/test
      const staticRes = await request(app).get(`/uploads/${detailName}`);
      expect(staticRes.status).toBe(200);
      expect(staticRes.headers['x-content-type-options']).toBe('nosniff');
      expect(staticRes.headers['content-security-policy']).toBe(
        "default-src 'none'; sandbox"
      );
      expect(staticRes.headers['cross-origin-resource-policy']).toBe(
        'cross-origin'
      );
    });

    it('preserves valid MP4 video uploads via field "file" using magic bytes without running sharp', async () => {
      mockAuthenticatedUser({
        id: 'seller-vid',
        supabaseUserId: 'supa-seller-vid',
        role: 'SELLER',
      });
      const token = makeFakeJwt('aal2');

      // Cabeçalho ISO-BMFF MP4 válido (ftypisom)
      const mp4Buffer = Buffer.concat([
        Buffer.from([0x00, 0x00, 0x00, 0x18]),
        Buffer.from('ftypisom', 'ascii'),
        Buffer.alloc(32, 0),
      ]);

      const res = await request(app)
        .post('/api/uploads')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', mp4Buffer, {
          filename: 'demo-product.mp4',
          contentType: 'video/mp4',
        });

      expect(res.status).toBe(201);
      expect(res.body.mediaType).toBe('VIDEO');
      expect(res.body.storage).toBe('local');
      expect(res.body.url).toMatch(/\/uploads\/[0-9a-f-]+\.mp4$/i);
      expect(res.body.url).not.toContain('demo-product');

      const vidName = path.basename(new URL(res.body.url).pathname);
      createdFiles.push(path.join(uploadsDir, vidName));
    });
  });

  describe('3. Strict Media URL Allowlist (Products, Reviews & Profile Avatar)', () => {
    it('rejects arbitrary external, javascript:, and data: media URLs with 400 UNTRUSTED_MEDIA_URL and allows official media origins', async () => {
      process.env.CLOUDINARY_CLOUD_NAME = 'hteasy-prod';
      process.env.MEDIA_ALLOWED_ORIGINS = 'https://media.hteasy.com';

      expect(
        isAllowedMediaUrl(
          'https://res.cloudinary.com/hteasy-prod/image/upload/v1/hteasy/abc.webp'
        )
      ).toBe(true);
      expect(isAllowedMediaUrl('https://media.hteasy.com/products/1.webp')).toBe(
        true
      );
      expect(isAllowedMediaUrl('https://res.cloudinary.com/other-cloud/a.webp')).toBe(
        false
      );
      expect(isAllowedMediaUrl('https://evil.example/img.jpg')).toBe(false);
      expect(isAllowedMediaUrl('javascript:alert(1)')).toBe(false);
      expect(isAllowedMediaUrl('data:image/svg+xml,<svg/>')).toBe(false);
      expect(isAllowedMediaUrl('https://user:pass@res.cloudinary.com/hteasy-prod/a.webp')).toBe(
        false
      );

      // Testa endpoints HTTP reais: produto, avaliação e avatar
      mockAuthenticatedUser({
        id: 'seller-3',
        supabaseUserId: 'supa-seller-3',
        role: 'SELLER',
      });
      const token = makeFakeJwt('aal2');

      const badUrls = [
        'https://evil.example/img.jpg',
        'javascript:alert(1)',
        'data:image/svg+xml,<svg onload=alert(1)>',
      ];

      for (const badUrl of badUrls) {
        const prodRes = await request(app)
          .post('/api/products')
          .set('Authorization', `Bearer ${token}`)
          .send({
            title: 'Produto Teste Seguro',
            description: 'Descricao suficientemente longa para o produto.',
            priceCents: 2500,
            stock: 5,
            categoryId: '11111111-1111-4111-8111-111111111111',
            images: [badUrl],
          });
        expect(prodRes.status).toBe(400);
        expect(prodRes.body.code).toBe('UNTRUSTED_MEDIA_URL');

        const reviewRes = await request(app)
          .post('/api/products/11111111-1111-4111-8111-111111111111/reviews')
          .set('Authorization', `Bearer ${token}`)
          .send({
            rating: 5,
            comment: 'Muito bom',
            media: [{ url: badUrl, mediaType: 'IMAGE' }],
          });
        expect(reviewRes.status).toBe(400);
        expect(reviewRes.body.code).toBe('UNTRUSTED_MEDIA_URL');

        const avatarRes = await request(app)
          .patch('/api/profile')
          .set('Authorization', `Bearer ${token}`)
          .send({ avatarUrl: badUrl });
        expect(avatarRes.status).toBe(400);
        expect(avatarRes.body.code).toBe('UNTRUSTED_MEDIA_URL');
      }

      // URL oficial do Cloudinary passa em produto e perfil
      const officialUrl =
        'https://res.cloudinary.com/hteasy-prod/image/upload/v1/hteasy/ok.webp';

      vi.spyOn(productService, 'create').mockResolvedValue({
        id: 'prod-ok',
        title: 'Produto Teste Seguro',
      } as never);
      const okProd = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Produto Teste Seguro',
          description: 'Descricao suficientemente longa para o produto.',
          priceCents: 2500,
          stock: 5,
          categoryId: '11111111-1111-4111-8111-111111111111',
          images: [officialUrl],
        });
      expect(okProd.status).toBe(201);

      vi.spyOn(profileService, 'updateProfile').mockResolvedValue({
        id: 'seller-3',
        avatarUrl: officialUrl,
      } as never);
      const okProfile = await request(app)
        .patch('/api/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({ avatarUrl: officialUrl });
      expect(okProfile.status).toBe(200);
    });
  });

  describe('4. Production Storage Guard (No Local Disk Fallback)', () => {
    it('returns 503 STORAGE_NOT_CONFIGURED in production when Cloudinary is not configured and writes nothing to disk', async () => {
      process.env.NODE_ENV = 'production';
      mockAuthenticatedUser({
        id: 'seller-prod',
        supabaseUserId: 'supa-seller-prod',
        role: 'SELLER',
      });
      const token = makeFakeJwt('aal2');
      const writeSpy = vi.spyOn(fs.promises, 'writeFile');

      const validPng = await sharp({
        create: { width: 80, height: 80, channels: 3, background: { r: 10, g: 20, b: 30 } },
      })
        .png()
        .toBuffer();

      const res = await request(app)
        .post('/api/uploads')
        .set('Authorization', `Bearer ${token}`)
        .attach('image', validPng, { filename: 'photo.png', contentType: 'image/png' });

      expect(res.status).toBe(503);
      expect(res.body.code).toBe('STORAGE_NOT_CONFIGURED');
      expect(writeSpy).not.toHaveBeenCalled();
    });
  });

  describe('5. Malware Scanner & Malicious PDF Blocking', () => {
    it('blocks PDF containing /JavaScript and external antivirus threat detections with 400 MALWARE_DETECTED without persisting', async () => {
      mockAuthenticatedUser({
        id: 'buyer-kyc',
        supabaseUserId: 'supa-buyer-kyc',
        role: 'BUYER',
      });
      const token = makeFakeJwt('aal1');

      const createDocSpy = vi.spyOn(prisma.privateDocument, 'create');
      const writeSpy = vi.spyOn(fs.promises, 'writeFile');
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const maliciousPdf = Buffer.from(
        '%PDF-1.7\n1 0 obj << /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj\n%%EOF'
      );

      const res1 = await request(app)
        .post('/api/uploads/private-document')
        .set('Authorization', `Bearer ${token}`)
        .field('purpose', 'KYC_ID')
        .attach('document', maliciousPdf, {
          filename: 'id.pdf',
          contentType: 'application/pdf',
        });

      expect(res1.status).toBe(400);
      expect(res1.body.code).toBe('MALWARE_DETECTED');
      expect(createDocSpy).not.toHaveBeenCalled();
      expect(writeSpy).not.toHaveBeenCalled();

      // Testa rejeição por scanner antivírus externo mockado
      process.env.MALWARE_SCANNER_URL = 'https://av.internal.test/scan';
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ clean: false, infected: true, threat: 'EICAR-Test-Signature' }),
        })
      );

      const cleanLookingPdf = Buffer.from(
        '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF'
      );

      const res2 = await request(app)
        .post('/api/uploads/private-document')
        .set('Authorization', `Bearer ${token}`)
        .field('purpose', 'PROOF_OF_ADDRESS')
        .attach('document', cleanLookingPdf, {
          filename: 'bill.pdf',
          contentType: 'application/pdf',
        });

      expect(res2.status).toBe(400);
      expect(res2.body.code).toBe('MALWARE_DETECTED');
      expect(createDocSpy).not.toHaveBeenCalled();
      expect(writeSpy).not.toHaveBeenCalled();
    });
  });

  describe('6. Private Document Storage, Access Control & Short-lived Signed URLs (120s)', () => {
    it('stores clean KYC PDF privately, enforces owner/ADMIN-2FA access control, and rejects tampered or expired download tokens', async () => {
      const ownerId = 'owner-user-1';
      const otherUserId = 'intruder-user-2';
      const adminId = 'admin-user-3';
      const docId = 'doc-uuid-1234';

      const storedRecords = new Map<
        string,
        {
          id: string;
          ownerId: string;
          purpose: string;
          storageProvider: string;
          storageKey: string;
          mimeType: string;
          sizeBytes: number;
          sha256: string;
          scanStatus: string;
          createdAt: Date;
        }
      >();

      vi.spyOn(prisma.privateDocument, 'create').mockImplementation(
        (async (args: { data: Record<string, unknown> }) => {
          const row = {
            id: docId,
            ownerId: String(args.data.ownerId),
            purpose: String(args.data.purpose),
            storageProvider: String(args.data.storageProvider),
            storageKey: String(args.data.storageKey),
            mimeType: String(args.data.mimeType),
            sizeBytes: Number(args.data.sizeBytes),
            sha256: String(args.data.sha256),
            scanStatus: String(args.data.scanStatus),
            createdAt: new Date(),
          };
          storedRecords.set(docId, row);
          createdFiles.push(path.join(privateDocsDir, row.storageKey));
          return {
            id: row.id,
            purpose: row.purpose,
            mimeType: row.mimeType,
            sizeBytes: row.sizeBytes,
            scanStatus: row.scanStatus,
            createdAt: row.createdAt,
          };
        }) as never
      );

      vi.spyOn(prisma.privateDocument, 'findUnique').mockImplementation(
        (async (args: { where: { id: string } }) => {
          return storedRecords.get(args.where.id) ?? null;
        }) as never
      );

      // 1. Dono sobe PDF limpo
      mockAuthenticatedUser({
        id: ownerId,
        supabaseUserId: 'supa-owner',
        role: 'BUYER',
      });
      const ownerToken = makeFakeJwt('aal1');
      const cleanPdf = Buffer.from(
        '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF'
      );

      const uploadRes = await request(app)
        .post('/api/uploads/private-document')
        .set('Authorization', `Bearer ${ownerToken}`)
        .field('purpose', 'KYC_ID')
        .attach('document', cleanPdf, {
          filename: 'passport.pdf',
          contentType: 'application/pdf',
        });

      expect(uploadRes.status).toBe(201);
      expect(uploadRes.body.document.id).toBe(docId);
      expect(uploadRes.body.document.purpose).toBe('KYC_ID');
      expect(uploadRes.body.document.storageKey).toBeUndefined();
      expect(uploadRes.body.document.url).toBeUndefined();

      // 2. Dono gera URL assinada de 120s
      const ownerSignedRes = await request(app)
        .get(`/api/uploads/private-document/${docId}/signed-url`)
        .set('Authorization', `Bearer ${ownerToken}`);

      expect(ownerSignedRes.status).toBe(200);
      expect(ownerSignedRes.body.expiresInSeconds).toBe(120);
      expect(typeof ownerSignedRes.body.url).toBe('string');

      // 3. Baixa documento com o token válido e verifica cabeçalhos seguros
      const signedPath = new URL(ownerSignedRes.body.url).pathname + new URL(ownerSignedRes.body.url).search;
      const downloadRes = await request(app).get(signedPath);
      expect(downloadRes.status).toBe(200);
      expect(downloadRes.headers['cache-control']).toBe('no-store');
      expect(downloadRes.headers['x-content-type-options']).toBe('nosniff');
      expect(downloadRes.headers['content-disposition']).toContain('attachment');
      expect(Buffer.from(downloadRes.body).toString('ascii')).toContain('%PDF-1.4');

      // 4. Outro usuário recebe 403 FORBIDDEN
      mockAuthenticatedUser({
        id: otherUserId,
        supabaseUserId: 'supa-other',
        role: 'BUYER',
      });
      const otherSignedRes = await request(app)
        .get(`/api/uploads/private-document/${docId}/signed-url`)
        .set('Authorization', `Bearer ${makeFakeJwt('aal1')}`);
      expect(otherSignedRes.status).toBe(403);
      expect(otherSignedRes.body.code).toBe('FORBIDDEN');

      // 5. ADMIN com 2FA (aal2) pode gerar URL assinada
      mockAuthenticatedUser({
        id: adminId,
        supabaseUserId: 'supa-admin',
        role: 'ADMIN',
        twoFactorEnabled: true,
      });
      const adminSignedRes = await request(app)
        .get(`/api/uploads/private-document/${docId}/signed-url`)
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`);
      expect(adminSignedRes.status).toBe(200);
      expect(adminSignedRes.body.expiresInSeconds).toBe(120);

      // 6. Token adulterado -> 403 INVALID_SIGNED_URL
      const tamperedRes = await request(app).get(
        `${signedPath}tampered`
      );
      expect(tamperedRes.status).toBe(403);
      expect(tamperedRes.body.code).toBe('INVALID_SIGNED_URL');

      // 7. Token expirado -> 403 SIGNED_URL_EXPIRED
      const expired = createSignedLocalDocumentToken(docId, -10);
      const expiredRes = await request(app).get(
        `/api/uploads/private-document/download?token=${encodeURIComponent(expired.token)}`
      );
      expect(expiredRes.status).toBe(403);
      expect(expiredRes.body.code).toBe('SIGNED_URL_EXPIRED');
    });

    it('isolates GET /api/uploads/private-document between users and requires ADMIN with aal2 for ?ownerId queries without leaking storageKey', async () => {
      const ownerA = '11111111-1111-4111-8111-111111111111';
      const ownerB = '22222222-2222-4222-8222-222222222222';
      const adminId = '33333333-3333-4333-8333-333333333333';

      const findManySpy = vi
        .spyOn(prisma.privateDocument, 'findMany')
        .mockResolvedValue([
          {
            id: 'doc-b-1',
            ownerId: ownerB,
            purpose: 'KYC_ID',
            mimeType: 'application/pdf',
            sizeBytes: 4096,
            scanStatus: 'CLEAN',
            createdAt: new Date(),
          },
        ] as never);

      // 1. Comprador A tentando listar ?ownerId=B -> 403 FORBIDDEN
      mockAuthenticatedUser({
        id: ownerA,
        supabaseUserId: 'supa-a',
        role: 'BUYER',
      });
      const forbiddenRes = await request(app)
        .get(`/api/uploads/private-document?ownerId=${ownerB}`)
        .set('Authorization', `Bearer ${makeFakeJwt('aal1')}`);

      expect(forbiddenRes.status).toBe(403);
      expect(forbiddenRes.body.code).toBe('FORBIDDEN');
      expect(findManySpy).not.toHaveBeenCalled();

      // 2. Dono lista seus próprios documentos (sem ownerId)
      mockAuthenticatedUser({
        id: ownerB,
        supabaseUserId: 'supa-b',
        role: 'BUYER',
      });
      const ownRes = await request(app)
        .get('/api/uploads/private-document')
        .set('Authorization', `Bearer ${makeFakeJwt('aal1')}`);

      expect(ownRes.status).toBe(200);
      expect(ownRes.body.documents).toHaveLength(1);
      expect(ownRes.body.documents[0].storageKey).toBeUndefined();
      expect(ownRes.body.documents[0].sha256).toBeUndefined();
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { ownerId: ownerB },
          select: {
            id: true,
            ownerId: true,
            purpose: true,
            mimeType: true,
            sizeBytes: true,
            scanStatus: true,
            createdAt: true,
          },
        })
      );

      // 3. Admin sem aal2 tentando listar ?ownerId=B -> 403 MFA_VERIFICATION_REQUIRED
      mockAuthenticatedUser({
        id: adminId,
        supabaseUserId: 'supa-admin',
        role: 'ADMIN',
        twoFactorEnabled: true,
      });
      const adminAal1Res = await request(app)
        .get(`/api/uploads/private-document?ownerId=${ownerB}`)
        .set('Authorization', `Bearer ${makeFakeJwt('aal1')}`);

      expect(adminAal1Res.status).toBe(403);
      expect(adminAal1Res.body.code).toBe('MFA_VERIFICATION_REQUIRED');

      // 4. Admin com aal2 lista ?ownerId=B sem vazar storageKey nem sha256
      const adminAal2Res = await request(app)
        .get(`/api/uploads/private-document?ownerId=${ownerB}`)
        .set('Authorization', `Bearer ${makeFakeJwt('aal2')}`);

      expect(adminAal2Res.status).toBe(200);
      expect(adminAal2Res.body.documents).toHaveLength(1);
      expect(adminAal2Res.body.documents[0].id).toBe('doc-b-1');
      expect(adminAal2Res.body.documents[0].storageKey).toBeUndefined();
      expect(adminAal2Res.body.documents[0].sha256).toBeUndefined();
    });
  });
});
