import type { Prisma, Role } from '@prisma/client';
import { prisma } from './prisma';

export interface RlsActor {
  userId: string;
  role: Role;
}

export interface RlsTransactionOptions {
  maxWait?: number;
  timeout?: number;
}

/**
 * Executa uma transação Prisma propagando o contexto de RLS (app.current_user_id,
 * app.current_user_role, app.rls_bypass='false') via set_config(..., true).
 * Compatível com Neon PgBouncer em transaction pooling: o parâmetro `is_local=true`
 * garante que o contexto expira automaticamente ao fim da transação sem vazar entre conexões.
 */
export async function withRlsContext<T>(
  actor: RlsActor,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: RlsTransactionOptions
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_user_id', ${actor.userId}, true)`;
    await tx.$executeRaw`SELECT set_config('app.current_user_role', ${actor.role}, true)`;
    await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'false', true)`;
    return fn(tx);
  }, options);
}

/**
 * Executa uma transação de sistema com app.rls_bypass='true' (estritamente para
 * fluxos sem usuário autenticado ou manutenção controlada: login, webhooks,
 * anonimização/exclusão de conta e gravação interna de auditoria).
 */
export async function withSystemRlsContext<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: RlsTransactionOptions
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_user_id', '', true)`;
    await tx.$executeRaw`SELECT set_config('app.current_user_role', '', true)`;
    await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'true', true)`;
    return fn(tx);
  }, options);
}
