import crypto from 'node:crypto';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { app } from '../../app';
import { prisma } from '../../lib/prisma';
import { getSupabaseAdmin } from '../../lib/supabase';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const char of cleaned) {
    const val = BASE32_ALPHABET.indexOf(char);
    if (val === -1) continue;
    bits += val.toString(2).padStart(5, '0');
  }

  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(base32Secret: string, stepOffset = 0): string {
  const key = decodeBase32(base32Secret);
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % 1_000_000).padStart(6, '0');
}

export async function enrollAndVerifyMfa(accessToken: string): Promise<{
  token: string;
  factorId: string;
  secret: string;
}> {
  const enrollRes = await request(app)
    .post('/api/auth/mfa/enroll')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ friendlyName: `Test Auth ${Date.now()}` });

  if (enrollRes.status !== 201 || !enrollRes.body?.factorId) {
    throw new Error(
      `Falha ao iniciar 2FA no teste (${enrollRes.status}): ${JSON.stringify(enrollRes.body)}`
    );
  }

  const { factorId, secret } = enrollRes.body as {
    factorId: string;
    secret: string;
  };

  let verifyRes = await request(app)
    .post('/api/auth/mfa/verify')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ factorId, code: generateTotpCode(secret) });

  // Caso tenha caído exatamente na virada do segundo 30, tenta uma vez no passo seguinte
  if (verifyRes.status !== 200) {
    await new Promise((r) => setTimeout(r, 1100));
    verifyRes = await request(app)
      .post('/api/auth/mfa/verify')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ factorId, code: generateTotpCode(secret) });
  }

  if (verifyRes.status !== 200 || !verifyRes.body?.token) {
    throw new Error(
      `Falha ao verificar 2FA no teste (${verifyRes.status}): ${JSON.stringify(verifyRes.body)}`
    );
  }

  return {
    token: verifyRes.body.token as string,
    factorId,
    secret,
  };
}

export async function promoteUserWithMfa(
  userId: string,
  accessToken: string,
  role: Role
): Promise<{ token: string; factorId: string; secret: string }> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      role,
      emailVerified: true,
      ...(role === 'SELLER' ? { sellerStatus: 'APPROVED' } : {}),
    },
  });

  return enrollAndVerifyMfa(accessToken);
}

export async function cleanupTestUsers(userIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const users = await prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, supabaseUserId: true },
  });

  const supabaseAdmin = getSupabaseAdmin();
  for (const u of users) {
    if (u.supabaseUserId) {
      await supabaseAdmin.auth.admin
        .deleteUser(u.supabaseUserId)
        .catch(() => {});
    }
  }

  const orders = await prisma.order.findMany({
    where: { buyerId: { in: uniqueIds } },
    select: { id: true },
  });
  const orderIds = orders.map((o) => o.id);

  if (orderIds.length > 0) {
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.shipment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  }

  const products = await prisma.product.findMany({
    where: { sellerId: { in: uniqueIds } },
    select: { id: true },
  });
  const productIds = products.map((p) => p.id);

  if (productIds.length > 0) {
    await prisma.cartItem.deleteMany({
      where: { productId: { in: productIds } },
    });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  }

  await prisma.sensitiveChangeRequest.deleteMany({
    where: { userId: { in: uniqueIds } },
  });
  await prisma.sellerApplication.deleteMany({
    where: { userId: { in: uniqueIds } },
  });
  await prisma.notification.deleteMany({
    where: { userId: { in: uniqueIds } },
  });
  await prisma.emailVerificationCode.deleteMany({
    where: { userId: { in: uniqueIds } },
  });
  await prisma.passwordResetToken.deleteMany({
    where: { userId: { in: uniqueIds } },
  });
  await prisma.cart.deleteMany({ where: { userId: { in: uniqueIds } } });
  await prisma.address.deleteMany({ where: { userId: { in: uniqueIds } } });
  await prisma.user.deleteMany({ where: { id: { in: uniqueIds } } });
}