import type {
  PayoutChannel,
  Prisma,
  Role,
  SellerApplicationStatus,
  WithdrawalStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/appError';
import { createSupabaseAnonClient } from '../lib/supabase';
import {
  encryptSensitivePayload,
  extractLast4Digits,
} from '../lib/encryption';
import { withRlsContext, type RlsActor } from '../lib/rls';
import { escrowService } from './escrow.service';
import { notificationService } from './notification.service';
import { recordAuditEvent, type AuditRequestContext } from './audit.service';

export const MIN_WITHDRAWAL_CENTS = 1000; // $10.00 USD
export const MAX_DAILY_WITHDRAWAL_CENTS = 50000; // $500.00 USD / 24h
export const PAYOUT_CHANGE_LOCK_HOURS = 48;

const DAY_MS = 24 * 60 * 60 * 1000;
const LOCK_MS = PAYOUT_CHANGE_LOCK_HOURS * 60 * 60 * 1000;

export interface CreatePayoutAccountInput {
  channel: PayoutChannel;
  accountHolderName: string;
  accountLabel?: string;
  walletPhone?: string;
  bankName?: string;
  accountNumber?: string;
  routingNumber?: string;
  isDefault?: boolean;
  currentPassword: string;
}

export interface RequestWithdrawalInput {
  payoutAccountId: string;
  amountCents: number;
  currentPassword: string;
}

export interface ReviewWithdrawalInput {
  decision: 'PROCESSING' | 'COMPLETED' | 'REJECTED';
  rejectionReason?: string;
}

const payoutAccountPublicSelect = {
  id: true,
  channel: true,
  accountLabel: true,
  accountHolderName: true,
  accountLast4: true,
  isDefault: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

function isKycApprovedForPayout(user: {
  role?: Role | null;
  sellerStatus: SellerApplicationStatus;
  documentNumberHash: string | null;
}): boolean {
  if (user.role === 'ADMIN') {
    return true;
  }
  return user.sellerStatus === 'APPROVED' && Boolean(user.documentNumberHash);
}

async function verifyCurrentPassword(email: string, password: string) {
  const anonClient = createSupabaseAnonClient();
  const { error } = await anonClient.auth.signInWithPassword({
    email,
    password,
  });
  if (error) {
    throw new AppError(
      'INVALID_CURRENT_PASSWORD',
      'Modpas aktyèl la pa kòrèk.',
      400
    );
  }
}

export const withdrawalService = {
  async getSellerWalletSummary(sellerId: string, actor?: RlsActor) {
    const resolvedActor: RlsActor = actor ?? { userId: sellerId, role: 'SELLER' };
    await escrowService.reconcileMaturedEntriesForSeller(sellerId, resolvedActor);

    const since24h = new Date(Date.now() - DAY_MS);

    const [user, wallet, payoutAccounts, recentWithdrawals] = await withRlsContext(
      resolvedActor,
      async (tx) =>
        Promise.all([
          tx.user.findUnique({
            where: { id: sellerId },
            select: {
              id: true,
              role: true,
              sellerStatus: true,
              documentNumberHash: true,
              twoFactorEnabled: true,
              withdrawalLockedUntil: true,
            },
          }),
          tx.sellerWallet.upsert({
            where: { userId: sellerId },
            create: {
              userId: sellerId,
              currency: 'USD',
              heldCents: 0,
              availableCents: 0,
              totalWithdrawnCents: 0,
            },
            update: {},
          }),
          tx.payoutAccount.findMany({
            where: { userId: sellerId, isActive: true },
            orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
            select: payoutAccountPublicSelect,
          }),
          tx.withdrawalRequest.aggregate({
            where: {
              sellerId,
              status: { in: ['PENDING', 'PROCESSING', 'COMPLETED'] },
              createdAt: { gte: since24h },
            },
            _sum: { amountCents: true },
          }),
        ])
    );

    if (!user) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    const dailyUsedCents = recentWithdrawals._sum.amountCents ?? 0;
    const dailyRemainingCents = Math.max(
      0,
      MAX_DAILY_WITHDRAWAL_CENTS - dailyUsedCents
    );
    const now = new Date();
    const isWithdrawalLocked = Boolean(
      user.withdrawalLockedUntil && user.withdrawalLockedUntil > now
    );
    const kycApproved = isKycApprovedForPayout(user);

    return {
      wallet: {
        currency: wallet.currency,
        heldCents: wallet.heldCents,
        availableCents: wallet.availableCents,
        totalWithdrawnCents: wallet.totalWithdrawnCents,
      },
      limits: {
        minWithdrawalCents: MIN_WITHDRAWAL_CENTS,
        maxDailyWithdrawalCents: MAX_DAILY_WITHDRAWAL_CENTS,
        dailyUsedCents,
        dailyRemainingCents,
      },
      security: {
        kycApproved,
        twoFactorEnabled: user.twoFactorEnabled,
        withdrawalLockedUntil: user.withdrawalLockedUntil,
        isWithdrawalLocked,
      },
      payoutAccounts,
    };
  },

  async createPayoutAccount(
    sellerId: string,
    input: CreatePayoutAccountInput,
    actor?: RlsActor
  ) {
    const resolvedActor: RlsActor = actor ?? { userId: sellerId, role: 'SELLER' };
    const user = await withRlsContext(resolvedActor, (tx) =>
      tx.user.findUnique({
        where: { id: sellerId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          sellerStatus: true,
          documentNumberHash: true,
          twoFactorEnabled: true,
        },
      })
    );

    if (!user) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    if (!user.twoFactorEnabled) {
      throw new AppError(
        'MFA_SETUP_REQUIRED',
        'Aktive 2FA anvan ou anrejistre kont retrè.',
        403
      );
    }

    if (!isKycApprovedForPayout(user)) {
      throw new AppError(
        'KYC_REQUIRED',
        'Verifikasyon KYC vandè ou a dwe apwouve anvan ou konfigire kont retrè.',
        403
      );
    }

    // Reautenticação obrigatória para cadastrar ou trocar conta de saque
    await verifyCurrentPassword(user.email, input.currentPassword);

    let last4: string;
    let label: string;
    let sensitiveDetails: Record<string, string>;

    if (input.channel === 'MONCASH' || input.channel === 'NATCASH') {
      const phone = (input.walletPhone || '').trim();
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 8 || digits.length > 15) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Antre yon nimewo telefòn valab pou MonCash oswa NatCash.',
          400
        );
      }
      last4 = extractLast4Digits(digits);
      label =
        input.accountLabel?.trim() ||
        `${input.channel === 'MONCASH' ? 'MonCash' : 'NatCash'} ****${last4}`;
      sensitiveDetails = {
        walletPhone: phone,
      };
    } else {
      const bankName = (input.bankName || '').trim();
      const accountNumber = (input.accountNumber || '').trim();
      const digits = accountNumber.replace(/\D/g, '');
      if (bankName.length < 2 || digits.length < 6 || digits.length > 34) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Antre non bank la ak nimewo kont bankè a kòrèkteman.',
          400
        );
      }
      last4 = extractLast4Digits(digits);
      label = input.accountLabel?.trim() || `${bankName} ****${last4}`;
      sensitiveDetails = {
        bankName,
        accountNumber,
        ...(input.routingNumber?.trim()
          ? { routingNumber: input.routingNumber.trim() }
          : {}),
      };
    }

    const encryptedDetails = encryptSensitivePayload(sensitiveDetails);
    const lockUntil = new Date(Date.now() + LOCK_MS);

    const account = await withRlsContext(resolvedActor, async (tx) => {
      const existingCount = await tx.payoutAccount.count({
        where: { userId: sellerId, isActive: true },
      });
      const shouldBeDefault = input.isDefault === true || existingCount === 0;

      if (shouldBeDefault) {
        await tx.payoutAccount.updateMany({
          where: { userId: sellerId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const created = await tx.payoutAccount.create({
        data: {
          userId: sellerId,
          channel: input.channel,
          accountLabel: label,
          accountHolderName: input.accountHolderName.trim(),
          accountLast4: last4,
          encryptedDetails,
          isDefault: shouldBeDefault,
          isActive: true,
        },
        select: payoutAccountPublicSelect,
      });

      // Regra de segurança §2: alterar/adicionar conta de saque aciona trava de 48h
      await tx.user.update({
        where: { id: sellerId },
        data: { withdrawalLockedUntil: lockUntil },
      });

      return created;
    });

    notificationService
      .createAndDispatch({
        userId: sellerId,
        type: 'SYSTEM',
        title: 'Kont retrè lajan anrejistre',
        body: `Ou ajoute kont retrè "${account.accountLabel}". Pou sekirite ou, retrè lajan yo bloke pandan ${PAYOUT_CHANGE_LOCK_HOURS} èdtan.`,
        data: { route: '/seller' },
        sendEmail: true,
        emailSubject: 'HTEasy Sekirite | Kont retrè mete ajou',
      })
      .catch(() => {});

    return {
      payoutAccount: account,
      withdrawalLockedUntil: lockUntil,
    };
  },

  async requestWithdrawal(
    sellerId: string,
    input: RequestWithdrawalInput,
    auditCtx?: AuditRequestContext
  ) {
    if (
      !Number.isInteger(input.amountCents) ||
      input.amountCents < MIN_WITHDRAWAL_CENTS
    ) {
      throw new AppError(
        'WITHDRAWAL_BELOW_MINIMUM',
        'Montan minimòm pou retrè a se $10.00 USD.',
        400
      );
    }

    if (input.amountCents > MAX_DAILY_WITHDRAWAL_CENTS) {
      throw new AppError(
        'DAILY_WITHDRAWAL_LIMIT_EXCEEDED',
        'Limit maksimòm retrè pa jou se $500.00 USD.',
        400
      );
    }

    // Reconcilia lançamentos vencidos (>= 8 dias sem disputa) antes de conferir saldo
    await escrowService.reconcileMaturedEntriesForSeller(sellerId);

    const user = await prisma.user.findUnique({
      where: { id: sellerId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        sellerStatus: true,
        documentNumberHash: true,
        twoFactorEnabled: true,
        withdrawalLockedUntil: true,
      },
    });

    if (!user || !user.isActive) {
      throw new AppError('USER_NOT_FOUND', 'Itilizatè a pa jwenn.', 404);
    }

    if (!user.twoFactorEnabled) {
      throw new AppError(
        'MFA_SETUP_REQUIRED',
        'Ou dwe aktive 2FA pou mande yon retrè lajan.',
        403
      );
    }

    if (!isKycApprovedForPayout(user)) {
      throw new AppError(
        'KYC_REQUIRED',
        'Verifikasyon KYC vandè ou a dwe apwouve anvan ou retire lajan.',
        403
      );
    }

    const now = new Date();
    if (user.withdrawalLockedUntil && user.withdrawalLockedUntil > now) {
      throw new AppError(
        'WITHDRAWAL_LOCKED_48H',
        'Retrè lajan bloke pou 48 èdtan pou sekirite apre yon chanjman sansib nan kont ou.',
        403
      );
    }

    // Reautenticação obrigatória para sacar
    await verifyCurrentPassword(user.email, input.currentPassword);

    const withdrawal = await prisma.$transaction(
      async (tx) => {
        const payoutAccount = await tx.payoutAccount.findFirst({
          where: {
            id: input.payoutAccountId,
            userId: sellerId,
            isActive: true,
          },
          select: payoutAccountPublicSelect,
        });

        if (!payoutAccount) {
          throw new AppError(
            'PAYOUT_ACCOUNT_NOT_FOUND',
            'Kont retrè lajan an pa jwenn.',
            404
          );
        }

        // Garante existência da carteira e aplica trava de linha para serializar corridas
        await tx.sellerWallet.upsert({
          where: { userId: sellerId },
          create: {
            userId: sellerId,
            currency: 'USD',
            heldCents: 0,
            availableCents: 0,
            totalWithdrawnCents: 0,
          },
          update: {},
        });

        await tx.$queryRaw`SELECT id FROM seller_wallets WHERE user_id = ${sellerId} FOR UPDATE`;

        // Valida teto diário ($500 USD / 24h) dentro da trava serializada
        const since24h = new Date(Date.now() - DAY_MS);
        const dailyAgg = await tx.withdrawalRequest.aggregate({
          where: {
            sellerId,
            status: { in: ['PENDING', 'PROCESSING', 'COMPLETED'] },
            createdAt: { gte: since24h },
          },
          _sum: { amountCents: true },
        });

        const usedTodayCents = dailyAgg._sum.amountCents ?? 0;
        if (usedTodayCents + input.amountCents > MAX_DAILY_WITHDRAWAL_CENTS) {
          throw new AppError(
            'DAILY_WITHDRAWAL_LIMIT_EXCEEDED',
            'Ou depase limit maksimòm retrè $500.00 USD pou 24 èdtan yo.',
            400
          );
        }

        // Débito atômico exclusivamente sobre saldo DISPONÍVEL (nunca saldo retido)
        const debited = await tx.sellerWallet.updateMany({
          where: {
            userId: sellerId,
            availableCents: { gte: input.amountCents },
          },
          data: {
            availableCents: { decrement: input.amountCents },
          },
        });

        if (debited.count === 0) {
          throw new AppError(
            'INSUFFICIENT_AVAILABLE_BALANCE',
            'Balans disponib ou a pa ase pou retrè sa a. Lajan ki bloke nan escrow poko disponib.',
            400
          );
        }

        const created = await tx.withdrawalRequest.create({
          data: {
            sellerId,
            payoutAccountId: payoutAccount.id,
            channel: payoutAccount.channel,
            amountCents: input.amountCents,
            currency: 'USD',
            status: 'PENDING',
          },
          include: {
            payoutAccount: { select: payoutAccountPublicSelect },
          },
        });

        const updatedWallet = await tx.sellerWallet.findUniqueOrThrow({
          where: { userId: sellerId },
          select: {
            heldCents: true,
            availableCents: true,
            totalWithdrawnCents: true,
          },
        });

        return { withdrawal: created, wallet: updatedWallet };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditEvent({
      actorId: sellerId,
      actorRole: 'SELLER',
      action: 'WITHDRAWAL_REQUESTED',
      targetType: 'WithdrawalRequest',
      targetId: withdrawal.withdrawal.id,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
      metadata: {
        amountCents: withdrawal.withdrawal.amountCents,
        channel: withdrawal.withdrawal.channel,
        accountLast4: withdrawal.withdrawal.payoutAccount.accountLast4,
      },
    });

    const amountDisplay = `$${(input.amountCents / 100).toFixed(2)} USD`;
    notificationService
      .createAndDispatch({
        userId: sellerId,
        type: 'SYSTEM',
        title: `Demann retrè ${amountDisplay} anrejistre`,
        body: `Demann retrè ${amountDisplay} ou a sou ${withdrawal.withdrawal.payoutAccount.accountLabel} ap trete pa ekip HTEasy.`,
        data: { route: '/seller', withdrawalId: withdrawal.withdrawal.id },
        sendEmail: true,
        emailSubject: `HTEasy | Demann retrè ${amountDisplay}`,
      })
      .catch(() => {});

    return withdrawal;
  },

  async listSellerWithdrawals(
    sellerId: string,
    page = 1,
    limit = 20,
    actor?: RlsActor
  ) {
    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
    const resolvedActor: RlsActor = actor ?? { userId: sellerId, role: 'SELLER' };

    return withRlsContext(resolvedActor, async (tx) => {
      const [withdrawals, total] = await Promise.all([
        tx.withdrawalRequest.findMany({
          where: { sellerId },
          orderBy: { createdAt: 'desc' },
          skip: (safePage - 1) * safeLimit,
          take: safeLimit,
          include: {
            payoutAccount: { select: payoutAccountPublicSelect },
          },
        }),
        tx.withdrawalRequest.count({ where: { sellerId } }),
      ]);

      return {
        withdrawals,
        pagination: {
          page: safePage,
          limit: safeLimit,
          total,
          totalPages: Math.max(1, Math.ceil(total / safeLimit)),
        },
      };
    });
  },

  async listAdminWithdrawals(
    status?: WithdrawalStatus,
    page = 1,
    limit = 20,
    actor?: RlsActor
  ) {
    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
    const where: Prisma.WithdrawalRequestWhereInput = status ? { status } : {};

    return withRlsContext(
      actor ?? { userId: '', role: 'ADMIN' },
      async (tx) => {
        const [withdrawals, total] = await Promise.all([
          tx.withdrawalRequest.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (safePage - 1) * safeLimit,
            take: safeLimit,
            include: {
              seller: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  sellerStatus: true,
                },
              },
              payoutAccount: { select: payoutAccountPublicSelect },
              reviewedBy: { select: { id: true, name: true, email: true } },
            },
          }),
          tx.withdrawalRequest.count({ where }),
        ]);

        return {
          withdrawals,
          pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.max(1, Math.ceil(total / safeLimit)),
          },
        };
      }
    );
  },

  async reviewWithdrawal(
    withdrawalId: string,
    adminId: string,
    input: ReviewWithdrawalInput,
    auditCtx?: AuditRequestContext
  ) {
    if (
      input.decision === 'REJECTED' &&
      (!input.rejectionReason || input.rejectionReason.trim().length < 5)
    ) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Ekri rezon refi a (omwen 5 karaktè).',
        400
      );
    }

    const updated = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.withdrawalRequest.findUnique({
          where: { id: withdrawalId },
          include: {
            payoutAccount: { select: payoutAccountPublicSelect },
          },
        });

        if (!existing) {
          throw new AppError(
            'WITHDRAWAL_NOT_FOUND',
            'Demann retrè a pa jwenn.',
            404
          );
        }

        if (
          existing.status === 'COMPLETED' ||
          existing.status === 'REJECTED' ||
          existing.status === 'CANCELLED'
        ) {
          throw new AppError(
            'WITHDRAWAL_ALREADY_FINALIZED',
            'Demann retrè sa a deja finalize.',
            400
          );
        }

        const now = new Date();
        const transition = await tx.withdrawalRequest.updateMany({
          where: {
            id: withdrawalId,
            status: { in: ['PENDING', 'PROCESSING'] },
          },
          data: {
            status: input.decision,
            reviewedById: adminId,
            reviewedAt: now,
            rejectionReason:
              input.decision === 'REJECTED'
                ? input.rejectionReason!.trim()
                : null,
            processedAt: input.decision === 'COMPLETED' ? now : undefined,
          },
        });

        if (transition.count === 0) {
          throw new AppError(
            'WITHDRAWAL_ALREADY_FINALIZED',
            'Demann retrè sa a deja finalize.',
            400
          );
        }

        if (input.decision === 'COMPLETED') {
          await tx.sellerWallet.update({
            where: { userId: existing.sellerId },
            data: {
              totalWithdrawnCents: { increment: existing.amountCents },
            },
          });
        } else if (input.decision === 'REJECTED') {
          // Estorna atomicamente o valor de volta ao saldo disponível do vendedor
          await tx.sellerWallet.update({
            where: { userId: existing.sellerId },
            data: {
              availableCents: { increment: existing.amountCents },
            },
          });
        }

        return tx.withdrawalRequest.findUniqueOrThrow({
          where: { id: withdrawalId },
          include: {
            seller: { select: { id: true, name: true, email: true } },
            payoutAccount: { select: payoutAccountPublicSelect },
            reviewedBy: { select: { id: true, name: true, email: true } },
          },
        });
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditEvent({
      actorId: adminId,
      actorRole: 'ADMIN',
      action: 'WITHDRAWAL_REVIEWED',
      targetType: 'WithdrawalRequest',
      targetId: withdrawalId,
      ipHash: auditCtx?.ipHash,
      userAgent: auditCtx?.userAgent,
      metadata: {
        decision: input.decision,
        sellerId: updated.sellerId,
        amountCents: updated.amountCents,
        channel: updated.channel,
      },
    });

    const amountDisplay = `$${(updated.amountCents / 100).toFixed(2)} USD`;
    if (input.decision === 'COMPLETED' || input.decision === 'REJECTED') {
      notificationService
        .createAndDispatch({
          userId: updated.sellerId,
          type: 'SYSTEM',
          title:
            input.decision === 'COMPLETED'
              ? `Retrè ${amountDisplay} voye`
              : `Demann retrè ${amountDisplay} refize`,
          body:
            input.decision === 'COMPLETED'
              ? `Retrè ${amountDisplay} ou a sou ${updated.payoutAccount.accountLabel} fin trete.`
              : `Demann retrè ${amountDisplay} ou a refize (${updated.rejectionReason}). Lajan an retounen nan balans disponib ou.`,
          data: { route: '/seller', withdrawalId: updated.id },
          sendEmail: true,
          emailSubject: `HTEasy | Mizajou retrè ${amountDisplay}`,
        })
        .catch(() => {});
    }

    return updated;
  },
};
