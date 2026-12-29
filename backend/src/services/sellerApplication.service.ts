import crypto from 'node:crypto';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { withRlsContext, type RlsActor } from '../lib/rls';
import { notificationService } from './notification.service';
import { recordAuditEvent, type AuditRequestContext } from './audit.service';

export interface SubmitSellerApplicationInput {
  storeName: string;
  storeDescription: string;
  businessPhone: string;
  businessAddress: string;
  city: string;
  country: string;
  documentType: string;
  documentNumber: string;
}

function hashDocumentNumber(raw: string): { hash: string; last4: string } {
  const secret = process.env.DOCUMENT_HASH_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError(
      'INTERNAL_ERROR',
      'Konfigirasyon sekirite sèvè a manke.',
      500
    );
  }

  const normalized = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (normalized.length < 5) {
    throw new AppError(
      'INVALID_DOCUMENT',
      'Antre yon nimewo dokiman idantite ki valid.',
      400
    );
  }

  const hash = crypto
    .createHmac('sha256', secret)
    .update(normalized)
    .digest('hex');

  return {
    hash,
    last4: normalized.slice(-4),
  };
}

export const sellerApplicationService = {
  async getMyApplication(userId: string) {
    const [user, application] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          role: true,
          wantsToSell: true,
          sellerStatus: true,
          emailVerified: true,
          twoFactorEnabled: true,
        },
      }),
      prisma.sellerApplication.findUnique({
        where: { userId },
      }),
    ]);

    if (!user) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    return {
      role: user.role,
      wantsToSell: user.wantsToSell,
      sellerStatus: user.sellerStatus,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      application,
    };
  },

  async submitApplication(
    actor: {
      id: string;
      role: string;
      twoFactorEnabled: boolean;
      aal: 'aal1' | 'aal2';
    },
    input: SubmitSellerApplicationInput
  ) {
    if (actor.role === 'SELLER' || actor.role === 'ADMIN') {
      throw new AppError(
        'ALREADY_SELLER',
        'Kont ou an deja gen aksè kòm vandè.',
        400
      );
    }

    // Regra de segurança: 2FA ativo e validado antes de concluir o cadastro de vendedor
    if (!actor.twoFactorEnabled) {
      throw new AppError(
        'MFA_SETUP_REQUIRED',
        'Aktive otantifikasyon de faktè (2FA) nan Pwofil > Sekirite anvan ou soumèt demann vandè a.',
        403
      );
    }

    if (actor.aal !== 'aal2') {
      throw new AppError(
        'MFA_VERIFICATION_REQUIRED',
        'Konfime kòd 2FA ou a anvan ou soumèt demann vandè a.',
        403
      );
    }

    const { hash: documentHash, last4 } = hashDocumentNumber(
      input.documentNumber
    );

    // Garante unicidade do documento no banco (1 documento por conta)
    const duplicateDoc = await prisma.user.findFirst({
      where: {
        documentNumberHash: documentHash,
        NOT: { id: actor.id },
      },
      select: { id: true },
    });

    if (duplicateDoc) {
      throw new AppError(
        'DOCUMENT_ALREADY_IN_USE',
        'Nou pa t ka valide dokiman sa a. Verifye enfòmasyon ou yo oswa kontakte sipò.',
        409
      );
    }

    const application = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: actor.id },
        data: {
          wantsToSell: true,
          sellerStatus: 'UNDER_REVIEW',
          documentNumberHash: documentHash,
        },
      });

      return tx.sellerApplication.upsert({
        where: { userId: actor.id },
        create: {
          userId: actor.id,
          storeName: input.storeName.trim(),
          storeDescription: input.storeDescription.trim(),
          businessPhone: input.businessPhone.trim(),
          businessAddress: input.businessAddress.trim(),
          city: input.city.trim(),
          country: input.country.trim() || 'Haiti',
          documentType: input.documentType.trim().toUpperCase(),
          documentLast4: last4,
          status: 'UNDER_REVIEW',
          rejectionReason: null,
          reviewedById: null,
          reviewedAt: null,
          submittedAt: new Date(),
        },
        update: {
          storeName: input.storeName.trim(),
          storeDescription: input.storeDescription.trim(),
          businessPhone: input.businessPhone.trim(),
          businessAddress: input.businessAddress.trim(),
          city: input.city.trim(),
          country: input.country.trim() || 'Haiti',
          documentType: input.documentType.trim().toUpperCase(),
          documentLast4: last4,
          status: 'UNDER_REVIEW',
          rejectionReason: null,
          reviewedById: null,
          reviewedAt: null,
          submittedAt: new Date(),
        },
      });
    });

    // Notifica administradores sobre a nova solicitação
    const admins = await prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });

    const frontendBase = (
      process.env.FRONTEND_URL || 'http://localhost:5173'
    ).replace(/\/+$/, '');

    for (const admin of admins) {
      notificationService
        .createAndDispatch({
          userId: admin.id,
          type: 'SYSTEM',
          title: `Nouvo demann vandè: ${application.storeName}`,
          body: `Yon itilizatè soumèt dosye li pou vin vandè (${application.city}, ${application.country}). Verifye li nan panèl admin lan.`,
          data: { route: '/admin', applicationId: application.id },
          sendEmail: true,
          emailSubject: `HTEasy | Nouvo demann vandè (${application.storeName})`,
          ctaLabel: 'Verifye nan Admin',
          ctaUrl: `${frontendBase}/admin`,
        })
        .catch((err) => console.error('Erro ao notificar admin:', err));
    }

    return application;
  },

  async listAllAdmin(actor?: RlsActor) {
    return withRlsContext(actor ?? { userId: '', role: 'ADMIN' }, async (tx) => {
      return tx.sellerApplication.findMany({
        orderBy: [{ status: 'asc' }, { submittedAt: 'desc' }],
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              role: true,
              emailVerified: true,
              twoFactorEnabled: true,
              createdAt: true,
            },
          },
          reviewedBy: {
            select: { id: true, name: true },
          },
        },
      });
    });
  },

  async reviewApplication(
    applicationId: string,
    adminId: string,
    decision: 'APPROVED' | 'REJECTED',
    rejectionReason?: string,
    auditCtx?: AuditRequestContext
  ) {
    const existing = await prisma.sellerApplication.findUnique({
      where: { id: applicationId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            role: true,
            emailVerified: true,
            twoFactorEnabled: true,
          },
        },
      },
    });

    if (!existing) {
      throw new AppError(
        'APPLICATION_NOT_FOUND',
        'Demann vandè a pa jwenn.',
        404
      );
    }

    if (
      decision === 'APPROVED' &&
      (!existing.user.emailVerified || !existing.user.twoFactorEnabled)
    ) {
      throw new AppError(
        'SELLER_REQUIREMENTS_NOT_MET',
        'Kandida vandè a dwe gen imèl verifye ak 2FA aktive anvan apwobasyon.',
        400
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const appRecord = await tx.sellerApplication.update({
        where: { id: applicationId },
        data: {
          status: decision,
          rejectionReason:
            decision === 'REJECTED' ? rejectionReason?.trim() || null : null,
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      });

      await tx.user.update({
        where: { id: existing.userId },
        data: {
          sellerStatus: decision,
          ...(decision === 'APPROVED' && existing.user.role === 'BUYER'
            ? { role: 'SELLER' }
            : {}),
        },
      });

      return appRecord;
    });

    await recordAuditEvent({
      actorId: adminId,
      actorRole: 'ADMIN',
      action: 'SELLER_APPLICATION_REVIEWED',
      targetType: 'SellerApplication',
      targetId: applicationId,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
      metadata: {
        decision,
        applicantUserId: existing.userId,
        storeName: existing.storeName,
      },
    });

    const frontendBase = (
      process.env.FRONTEND_URL || 'http://localhost:5173'
    ).replace(/\/+$/, '');

    notificationService
      .createAndDispatch({
        userId: existing.userId,
        type: 'SYSTEM',
        title:
          decision === 'APPROVED'
            ? 'Felisitasyon! Kont vandè ou an apwouve'
            : 'Demann vandè ou a pa t apwouve',
        body:
          decision === 'APPROVED'
            ? `Boutik "${existing.storeName}" aktive kounye a. Ou ka pibliye pwodwi ou yo nan Espas Vandè a.`
            : `Demann pou "${existing.storeName}" refize${rejectionReason ? `: ${rejectionReason.trim()}` : '.'}`,
        data: { route: decision === 'APPROVED' ? '/seller' : '/profile' },
        sendEmail: true,
        emailSubject:
          decision === 'APPROVED'
            ? 'HTEasy | Kont vandè ou an apwouve'
            : 'HTEasy | Mizajou sou demann vandè ou a',
        ctaLabel: decision === 'APPROVED' ? 'Louvri Espas Vandè a' : 'Wè pwofil mwen',
        ctaUrl: `${frontendBase}${decision === 'APPROVED' ? '/seller' : '/profile'}`,
      })
      .catch((err) => console.error('Erro ao notificar candidato:', err));

    return updated;
  },
};