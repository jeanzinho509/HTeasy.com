import { withSystemRlsContext } from './rls';

export const ANONYMIZED_PLACEHOLDER = '[ANONYMIZED]';

/**
 * Política formal de retenção de dados do HTEasy (Bloco 6 / LGPD / conformidade fiscal).
 */
export const DATA_RETENTION_POLICIES = {
  /** Pedidos e registros financeiros mantidos anonimizados por 5 anos para compliance fiscal/anti-fraude. */
  FINANCIAL_AND_ORDERS_DAYS: 365 * 5,
  /** Dados de recebedores não-usuários em entregas/retiradas concluídas anonimizados após 90 dias. */
  NON_USER_RECIPIENT_DATA_DAYS: 90,
  /** Documentos privados KYC removidos na exclusão da conta ou após prazo regulatório de 5 anos. */
  PRIVATE_KYC_DOCUMENTS_DAYS: 365 * 5,
  /** Trilha de auditoria sem PII bruta mantida por 2 anos. */
  AUDIT_LOGS_DAYS: 365 * 2,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface PurgeExpiredRecipientDataResult {
  cutoffDate: Date;
  anonymizedOrderCount: number;
}

/**
 * Anonimiza dados pessoais de recebedores não-usuários (nome, telefone, nota e endereço)
 * em pedidos já concluídos (DELIVERED ou CANCELLED) há mais de 90 dias e sem disputa aberta.
 */
export async function purgeExpiredRecipientData(
  now: Date = new Date()
): Promise<PurgeExpiredRecipientDataResult> {
  const cutoffDate = new Date(
    now.getTime() - DATA_RETENTION_POLICIES.NON_USER_RECIPIENT_DATA_DAYS * DAY_MS
  );

  const anonymizedOrderCount = await withSystemRlsContext(async (tx) => {
    const result = await tx.order.updateMany({
      where: {
        status: { in: ['DELIVERED', 'CANCELLED'] },
        updatedAt: { lte: cutoffDate },
        OR: [
          { refundRequest: null },
          { refundRequest: { status: { not: 'PENDING_ADMIN' } } },
        ],
        AND: [
          {
            OR: [
              {
                recipientName: {
                  not: null,
                },
                NOT: { recipientName: ANONYMIZED_PLACEHOLDER },
              },
              {
                recipientPhone: {
                  not: null,
                },
                NOT: { recipientPhone: ANONYMIZED_PLACEHOLDER },
              },
              {
                recipientNote: { not: null },
              },
              {
                shippingAddress: { not: ANONYMIZED_PLACEHOLDER },
              },
            ],
          },
        ],
      },
      data: {
        recipientName: ANONYMIZED_PLACEHOLDER,
        recipientPhone: ANONYMIZED_PLACEHOLDER,
        recipientNote: null,
        shippingAddress: ANONYMIZED_PLACEHOLDER,
      },
    });

    return result.count;
  });

  return {
    cutoffDate,
    anonymizedOrderCount,
  };
}
