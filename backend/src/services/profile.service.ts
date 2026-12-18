import bcrypt from 'bcryptjs';
import type { AddressType, PaymentProvider } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';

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
  preferredPaymentProvider: true,
  locationPermission: true,
  twoFactorEnabled: true,
  emailVerified: true,
  phoneVerified: true,
  cookieAnalytics: true,
  cookieMarketing: true,
  createdAt: true,
};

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
  twoFactorEnabled?: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

interface UpdatePrivacyInput {
  cookieAnalytics?: boolean;
  cookieMarketing?: boolean;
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
    const normalizedEmail = data.email?.trim().toLowerCase();
    const normalizedUsername =
      data.username === undefined
        ? undefined
        : data.username?.trim().toLowerCase() || null;

    if (normalizedEmail) {
      const emailOwner = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });
      if (emailOwner && emailOwner.id !== userId) {
        throw new AppError(
          'EMAIL_ALREADY_EXISTS',
          'Gen yon lòt kont ki deja itilize imèl sa a.',
          409
        );
      }
    }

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

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        name: data.name?.trim(),
        preferredName:
          data.preferredName === undefined
            ? undefined
            : data.preferredName?.trim() || null,
        username: normalizedUsername,
        email: normalizedEmail,
        phone:
          data.phone === undefined ? undefined : data.phone?.trim() || null,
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

    return user;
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
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) {
      throw new AppError(
        'INVALID_CURRENT_PASSWORD',
        'Modpas aktyèl la pa kòrèk.',
        400
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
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
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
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
  },
};