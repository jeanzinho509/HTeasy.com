/// <reference types="node" />
import 'dotenv/config';
import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { getSupabaseAdmin } from '../src/lib/supabase';

const prisma = new PrismaClient();

async function findSupabaseUserByEmail(email: string) {
  const admin = getSupabaseAdmin();
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Erro ao listar usuários do Supabase: ${error.message}`);
    }

    const found = data.users.find(
      (u) => u.email?.toLowerCase() === email.toLowerCase()
    );
    if (found) return found;

    if (data.users.length < perPage) return null;
    page += 1;
  }
}

async function main() {
  const admin = getSupabaseAdmin();
  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      supabaseUserId: null,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      emailVerified: true,
    },
  });

  if (users.length === 0) {
    console.log('Nenhum usuário pendente de vínculo com o Supabase Auth.');
    return;
  }

  let linked = 0;
  let created = 0;

  for (const user of users) {
    const existing = await findSupabaseUserByEmail(user.email);

    if (existing) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          supabaseUserId: existing.id,
          ...(user.role === 'SELLER' ? { sellerStatus: 'APPROVED' } : {}),
        },
      });
      linked += 1;
      console.log(`Vinculado (já existia no Supabase): ${user.email}`);
      continue;
    }

    // Cria com senha aleatória forte (nunca logada); o usuário define/redefine via
    // fluxo de redefinição ou painel do Supabase antes de desativar o login legado.
    const randomInitialPassword = `${crypto.randomBytes(18).toString('base64url')}Aa1!`;

    const { data, error } = await admin.auth.admin.createUser({
      email: user.email,
      password: randomInitialPassword,
      email_confirm: user.emailVerified,
      user_metadata: {
        name: user.name,
      },
      app_metadata: {
        neon_user_id: user.id,
        role: user.role,
      },
    });

    if (error || !data.user) {
      console.error(`Falha ao migrar ${user.email}:`, error?.message);
      continue;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        supabaseUserId: data.user.id,
        ...(user.role === 'SELLER' ? { sellerStatus: 'APPROVED' } : {}),
      },
    });
    created += 1;
    console.log(`Criado e vinculado no Supabase: ${user.email}`);
  }

  console.log(`Concluído! Criados: ${created} | Vinculados: ${linked}`);
}

main()
  .catch((err) => {
    console.error('Erro na migração:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });