import crypto from 'node:crypto';
import type {
  AddressType,
  PaymentProvider,
  SensitiveChangeType,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import {
  sendEmailVerificationCode,
  sendNotificationEmail,
} from '../lib/mailer';
import {
  banSupabaseUser,
  createSupabaseAnonClient,
  getSupabaseAdmin,
} from '../lib/supabase';
import { notificationService } from './notification.service';

const profileSelect = {
  id: true,
  name: true,
  preferredName: true,
  username: true,
  email: true,
  phone: true,
  avatarUrl: true,
  taxAddress: true,
  role: true,
  wantsToSell: true,
  sellerStatus: true,
  withdrawalLockedUntil: true,
  preferredPaymentProvider: true,
  locationPermission: true,
  twoFactorEnabled: true,
  emailVerified: true,
  phoneVerified: true,
  cookieAnalytics: true,
  cookieMarketing: true,
  marketingEmailsEnabled: true,
  createdAt: true,
};

const WITHDRAWAL_LOCK_HOURS = 48;

interface UpdateProfileInput {
  name?: string;
  preferredName?: string | null;
  username?: string | null;
  email?: string;
  phone?: string | null;
  avatarUrl?: string | null;
  taxAddress?: string | null;
  preferredPaymentProvider?: PaymentProvider | null;
}

interface AddressInput {
  label: string;
  recipientName: string;
  phone?: string | null;
  street: string;
  city: string;
  state?: string | null;
  postalCode?: string | null;
  country?: string;
  type?: AddressType;
  businessHours?: string | null;
  notes?: string | null;
  isDefault?: boolean;
}

interface UpdateSecurityInput {
  locationPermission?: boolean;
}

interface UpdatePrivacyInput {
  cookieAnalytics?: boolean;
  cookieMarketing?: boolean;
  marketingEmailsEnabled?: boolean;
}

interface RequestContactChangeInput {
  type: SensitiveChangeType;
  newValue: string;
  currentPassword: string;
}

interface ConfirmContactChangeInput {
  requestId: string;
  oldCode: string;
  newCode: string;
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function constantTimeHashEquals(rawCode: string, expectedHash: string | null): boolean {
  if (!expectedHash) return false;
  const incomingHash = sha256(rawCode.trim());
  const bufA = Buffer.from(incomingHash, 'hex');
  const bufB = Buffer.from(expectedHash, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : null;
}

export const profileService = {
  async getFullProfile(userId: string) {
    const [user, addresses] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: profileSelect,
      }),
      prisma.address.findMany({
        where: { userId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    if (!user) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    return { user, addresses };
  },

  async updateProfile(userId: string, data: UpdateProfileInput) {
    const current = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, phone: true },
    });

    if (!current) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    const normalizedEmail = data.email?.trim().toLowerCase();
    const normalizedPhone =
      data.phone === undefined ? undefined : normalizePhone(data.phone);

    // Regra de segurança: e-mail e telefone só mudam pelo fluxo protegido
    // com reautenticação, confirmação nos dois lados e trava de saque de 48h.
    if (normalizedEmail !== undefined && normalizedEmail !== current.email) {
      throw new AppError(
        'SENSITIVE_CHANGE_REQUIRES_VERIFICATION',
        'Pou chanje imèl ou, itilize pwosedi sekirite ak verifikasyon nan Pwofil > Sekirite.',
        400
      );
    }

    if (
      normalizedPhone !== undefined &&
      normalizedPhone !== (current.phone ?? null)
    ) {
      throw new AppError(
        'SENSITIVE_CHANGE_REQUIRES_VERIFICATION',
        'Pou chanje telefòn ou, itilize pwosedi sekirite ak verifikasyon nan Pwofil > Sekirite.',
        400
      );
    }

    const normalizedUsername =
      data.username === undefined
        ? undefined
        : data.username?.trim().toLowerCase() || null;

    if (normalizedUsername) {
      const usernameOwner = await prisma.user.findUnique({
        where: { username: normalizedUsername },
      });
      if (usernameOwner && usernameOwner.id !== userId) {
        throw new AppError(
          'USERNAME_ALREADY_EXISTS',
          'Non itilizatè sa a deja pran.',
          409
        );
      }
    }

    return prisma.user.update({
      where: { id: userId },
      data: {
        name: data.name?.trim(),
        preferredName:
          data.preferredName === undefined
            ? undefined
            : data.preferredName?.trim() || null,
        username: normalizedUsername,
        avatarUrl:
          data.avatarUrl === undefined
            ? undefined
            : data.avatarUrl?.trim() || null,
        taxAddress:
          data.taxAddress === undefined
            ? undefined
            : data.taxAddress?.trim() || null,
        preferredPaymentProvider: data.preferredPaymentProvider,
      },
      select: profileSelect,
    });
  },

  async requestContactChange(userId: string, input: RequestContactChangeInput) {
    // Em produção sem provedor de SMS configurado, bloqueia troca de telefone antes de gerar códigos
    if (
      input.type === 'PHONE' &&
      process.env.NODE_ENV === 'production' &&
      !process.env.SMS_PROVIDER
    ) {
      throw new AppError(
        'SMS_CHANNEL_UNAVAILABLE',
        'Chanjman telefòn pa SMS poko aktif nan pwodiksyon.',
        503
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        supabaseUserId: true,
      },
    });

    if (!user || !user.supabaseUserId) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    // Reautenticação obrigatória antes de alterar e-mail ou telefone
    const anonClient = createSupabaseAnonClient();
    const { error: reauthError } = await anonClient.auth.signInWithPassword({
      email: user.email,
      password: input.currentPassword,
    });

    if (reauthError) {
      throw new AppError(
        'INVALID_CURRENT_PASSWORD',
        'Modpas aktyèl la pa kòrèk.',
        401
      );
    }

    const normalizedNew =
      input.type === 'EMAIL'
        ? input.newValue.trim().toLowerCase()
        : normalizePhone(input.newValue);

    if (!normalizedNew) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Antre nouvo valè a kòrèkteman.',
        400
      );
    }

    if (input.type === 'EMAIL') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedNew)) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Antre yon adrès imèl ki valid.',
          400
        );
      }
      if (normalizedNew === user.email) {
        throw new AppError(
          'SAME_VALUE',
          'Nouvo imèl la dwe diferan ak imèl aktyèl la.',
          400
        );
      }

      const duplicate = await prisma.user.findFirst({
        where: { email: normalizedNew, NOT: { id: userId } },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError(
          'CONTACT_UNAVAILABLE',
          'Nou pa t ka itilize nouvo adrès imèl sa a.',
          409
        );
      }
    } else {
      if (normalizedNew.length < 6 || normalizedNew.length > 40) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Antre yon nimewo telefòn ki valid.',
          400
        );
      }
      if (normalizedNew === (user.phone ?? '')) {
        throw new AppError(
          'SAME_VALUE',
          'Nouvo telefòn nan dwe diferan ak telefòn aktyèl la.',
          400
        );
      }

      const duplicate = await prisma.user.findFirst({
        where: { phone: normalizedNew, NOT: { id: userId } },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError(
          'CONTACT_UNAVAILABLE',
          'Nou pa t ka itilize nouvo nimewo telefòn sa a.',
          409
        );
      }
    }

    const oldCode = crypto.randomInt(100000, 1000000).toString();
    const newCode = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutos

    const record = await prisma.$transaction(async (tx) => {
      await tx.sensitiveChangeRequest.updateMany({
        where: { userId, type: input.type, completedAt: null },
        data: { expiresAt: new Date() },
      });

      return tx.sensitiveChangeRequest.create({
        data: {
          userId,
          type: input.type,
          oldValue: input.type === 'EMAIL' ? user.email : user.phone,
          newValue: normalizedNew,
          oldChannelCodeHash: sha256(oldCode),
          newChannelCodeHash: sha256(newCode),
          expiresAt,
        },
      });
    });

    // Envia confirmação nos dois lados sem gravar códigos em log
    let oldDelivered = false;
    let newDelivered = false;

    try {
      const resOld = await sendEmailVerificationCode({
        to: user.email,
        userName: user.name,
        code: oldCode,
      });
      oldDelivered = resOld.delivered;
    } catch {
      oldDelivered = false;
    }

    if (input.type === 'EMAIL') {
      try {
        const resNew = await sendEmailVerificationCode({
          to: normalizedNew,
          userName: user.name,
          code: newCode,
        });
        newDelivered = resNew.delivered;
      } catch {
        newDelivered = false;
      }
    }

    const isNonProd = process.env.NODE_ENV !== 'production';

    return {
      requestId: record.id,
      type: record.type,
      expiresAt: record.expiresAt,
      ...(isNonProd && (!oldDelivered || process.env.NODE_ENV === 'test')
        ? { devOldCode: oldCode }
        : {}),
      ...(isNonProd && (!newDelivered || process.env.NODE_ENV === 'test')
        ? { devNewCode: newCode }
        : {}),
    };
  },

  async confirmContactChange(userId: string, input: ConfirmContactChangeInput) {
    const request = await prisma.sensitiveChangeRequest.findFirst({
      where: {
        id: input.requestId,
        userId,
        completedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (!request) {
      throw new AppError(
        'INVALID_OR_EXPIRED_CODE',
        'Demann chanjman an pa valid oswa li ekspire.',
        400
      );
    }

    const oldValid = constantTimeHashEquals(
      input.oldCode,
      request.oldChannelCodeHash
    );
    const newValid = constantTimeHashEquals(
      input.newCode,
      request.newChannelCodeHash
    );

    if (!oldValid || !newValid) {
      throw new AppError(
        'INVALID_OR_EXPIRED_CODE',
        'Kòd verifikasyon yo pa kòrèk. Verifye tou de kòd yo.',
        400
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        supabaseUserId: true,
      },
    });

    if (!user || !user.supabaseUserId) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    const now = new Date();
    const lockUntil = new Date(
      now.getTime() + WITHDRAWAL_LOCK_HOURS * 60 * 60 * 1000
    );

    if (request.type === 'EMAIL') {
      const duplicate = await prisma.user.findFirst({
        where: { email: request.newValue, NOT: { id: userId } },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError(
          'CONTACT_UNAVAILABLE',
          'Nou pa t ka itilize nouvo adrès imèl sa a.',
          409
        );
      }

      const supabaseAdmin = getSupabaseAdmin();
      const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(
        user.supabaseUserId,
        {
          email: request.newValue,
          email_confirm: true,
        }
      );

      if (authErr) {
        throw new AppError(
          'INTERNAL_ERROR',
          'Nou pa t ka mete adrès imèl la ajou. Eseye ankò.',
          500
        );
      }
    } else {
      const duplicate = await prisma.user.findFirst({
        where: { phone: request.newValue, NOT: { id: userId } },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError(
          'CONTACT_UNAVAILABLE',
          'Nou pa t ka itilize nouvo nimewo telefòn sa a.',
          409
        );
      }
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      await tx.sensitiveChangeRequest.update({
        where: { id: request.id },
        data: {
          oldChannelVerifiedAt: now,
          newChannelVerifiedAt: now,
          completedAt: now,
        },
      });

      return tx.user.update({
        where: { id: userId },
        data:
          request.type === 'EMAIL'
            ? {
                email: request.newValue,
                emailVerified: true,
                withdrawalLockedUntil: lockUntil,
              }
            : {
                phone: request.newValue,
                phoneVerified: true,
                withdrawalLockedUntil: lockUntil,
              },
        select: profileSelect,
      });
    });

    // Alerta imediato ao usuário (e nos dois endereços quando o e-mail mudar)
    const alertTitle =
      request.type === 'EMAIL'
        ? 'Adrès imèl kont ou an chanje'
        : 'Nimewo telefòn kont ou an chanje';
    const alertBody = `Pou sekirite ou, retrè lajan sou kont ou an bloke pandan ${WITHDRAWAL_LOCK_HOURS} èdtan. Si se pa ou ki fè chanjman sa a, kontakte sipò HTEasy touswit.`;

    notificationService
      .createAndDispatch({
        userId,
        type: 'SYSTEM',
        title: alertTitle,
        body: alertBody,
        data: { route: '/profile?tab=security' },
        sendEmail: true,
        emailSubject: `HTEasy Sekirite | ${alertTitle}`,
      })
      .catch(() => {});

    if (request.type === 'EMAIL' && user.email !== request.newValue) {
      sendNotificationEmail({
        to: user.email,
        userName: user.name,
        subject: `HTEasy Sekirite | ${alertTitle}`,
        title: alertTitle,
        body: alertBody,
        category: 'TRANSACTIONAL_CRITICAL',
      }).catch(() => {});
    }

    return {
      user: updatedUser,
      withdrawalLockedUntil: lockUntil,
    };
  },

  async listAddresses(userId: string) {
    return prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  },

  async createAddress(userId: string, input: AddressInput) {
    return prisma.$transaction(async (tx) => {
      const existingCount = await tx.address.count({ where: { userId } });
      const shouldBeDefault = input.isDefault === true || existingCount === 0;

      if (shouldBeDefault) {
        await tx.address.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.address.create({
        data: {
          userId,
          label: input.label.trim(),
          recipientName: input.recipientName.trim(),
          phone: input.phone?.trim() || null,
          street: input.street.trim(),
          city: input.city.trim(),
          state: input.state?.trim() || null,
          postalCode: input.postalCode?.trim() || null,
          country: input.country?.trim() || 'Haiti',
          type: input.type || 'HOME',
          businessHours: input.businessHours?.trim() || null,
          notes: input.notes?.trim() || null,
          isDefault: shouldBeDefault,
        },
      });
    });
  },

  async updateAddress(
    userId: string,
    addressId: string,
    input: Partial<AddressInput>
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({
        where: { id: addressId, userId },
      });

      if (!existing) {
        throw new AppError('ADDRESS_NOT_FOUND', 'Adrès la pa jwenn.', 404);
      }

      if (input.isDefault === true) {
        await tx.address.updateMany({
          where: { userId, isDefault: true, NOT: { id: addressId } },
          data: { isDefault: false },
        });
      }

      return tx.address.update({
        where: { id: addressId },
        data: {
          label: input.label?.trim(),
          recipientName: input.recipientName?.trim(),
          phone:
            input.phone === undefined ? undefined : input.phone?.trim() || null,
          street: input.street?.trim(),
          city: input.city?.trim(),
          state:
            input.state === undefined ? undefined : input.state?.trim() || null,
          postalCode:
            input.postalCode === undefined
              ? undefined
              : input.postalCode?.trim() || null,
          country: input.country?.trim(),
          type: input.type,
          businessHours:
            input.businessHours === undefined
              ? undefined
              : input.businessHours?.trim() || null,
          notes:
            input.notes === undefined ? undefined : input.notes?.trim() || null,
          isDefault: input.isDefault,
        },
      });
    });
  },

  async setDefaultAddress(userId: string, addressId: string) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({
        where: { id: addressId, userId },
      });

      if (!existing) {
        throw new AppError('ADDRESS_NOT_FOUND', 'Adrès la pa jwenn.', 404);
      }

      await tx.address.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false },
      });

      return tx.address.update({
        where: { id: addressId },
        data: { isDefault: true },
      });
    });
  },

  async deleteAddress(userId: string, addressId: string) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({
        where: { id: addressId, userId },
      });

      if (!existing) {
        throw new AppError('ADDRESS_NOT_FOUND', 'Adrès la pa jwenn.', 404);
      }

      await tx.address.delete({ where: { id: addressId } });

      if (existing.isDefault) {
        const nextAddress = await tx.address.findFirst({
          where: { userId },
          orderBy: { createdAt: 'desc' },
        });
        if (nextAddress) {
          await tx.address.update({
            where: { id: nextAddress.id },
            data: { isDefault: true },
          });
        }
      }
    });
  },

  async updateSecurity(userId: string, data: UpdateSecurityInput) {
    return prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.locationPermission !== undefined
          ? { locationPermission: data.locationPermission }
          : {}),
      },
      select: profileSelect,
    });
  },

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string
  ) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, supabaseUserId: true },
    });
    if (!user || !user.supabaseUserId) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    const anonClient = createSupabaseAnonClient();
    const { error: reauthError } = await anonClient.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });

    if (reauthError) {
      throw new AppError(
        'INVALID_CURRENT_PASSWORD',
        'Modpas aktyèl la pa kòrèk.',
        400
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error: updateError } =
      await supabaseAdmin.auth.admin.updateUserById(user.supabaseUserId, {
        password: newPassword,
      });

    if (updateError) {
      throw new AppError(
        'INTERNAL_ERROR',
        'Nou pa t ka mete modpas la ajou.',
        500
      );
    }

    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: null },
    });
  },

  async updatePrivacy(userId: string, data: UpdatePrivacyInput) {
    return prisma.user.update({
      where: { id: userId },
      data,
      select: profileSelect,
    });
  },

  async exportUserData(userId: string) {
    const [user, addresses, orders, products] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: profileSelect,
      }),
      prisma.address.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.order.findMany({
        where: { buyerId: userId },
        orderBy: { createdAt: 'desc' },
        include: {
          items: {
            include: {
              product: { select: { id: true, title: true, slug: true } },
            },
          },
          payment: true,
          shipment: true,
        },
      }),
      prisma.product.findMany({
        where: { sellerId: userId },
        select: {
          id: true,
          title: true,
          slug: true,
          priceCents: true,
          stock: true,
          active: true,
          createdAt: true,
        },
      }),
    ]);

    if (!user) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    return {
      exportedAt: new Date().toISOString(),
      account: user,
      addresses,
      orders,
      listedProducts: products,
    };
  },

  async deactivateAccount(userId: string, password: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, supabaseUserId: true },
    });
    if (!user || !user.supabaseUserId) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    const anonClient = createSupabaseAnonClient();
    const { error: reauthError } = await anonClient.auth.signInWithPassword({
      email: user.email,
      password,
    });

    if (reauthError) {
      throw new AppError(
        'INVALID_CURRENT_PASSWORD',
        'Modpas la pa kòrèk. Nou pa ka anile kont la.',
        400
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          isActive: false,
          deletedAt: new Date(),
        },
      });

      await tx.product.updateMany({
        where: { sellerId: userId },
        data: { active: false },
      });

      const cart = await tx.cart.findUnique({ where: { userId } });
      if (cart) {
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      }
    });

    await banSupabaseUser(user.supabaseUserId);
  },
};