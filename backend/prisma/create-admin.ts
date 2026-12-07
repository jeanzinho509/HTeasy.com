import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const [, , rawName, rawEmail, rawPassword] = process.argv;

  const name = rawName?.trim();
  const email = rawEmail?.trim().toLowerCase();
  const password = rawPassword;

  if (!name || !email || !password) {
    console.error(
      'Uso: npx tsx prisma/create-admin.ts "Nome Completo" email@exemplo.com SenhaTemporaria123'
    );
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('A senha precisa ter pelo menos 8 caracteres.');
    process.exit(1);
  }

  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    const updated = await prisma.user.update({
      where: { email },
      data: { role: 'ADMIN', isActive: true },
      select: { id: true, name: true, email: true, role: true },
    });

    console.log(
      'Conta ja existia e foi promovida para ADMIN (a senha anterior foi mantida):',
      updated
    );
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: 'ADMIN',
    },
    select: { id: true, name: true, email: true, role: true },
  });

  console.log('Conta ADMIN criada com sucesso:', user);
}

main()
  .catch((err) => {
    console.error('Erro ao criar admin:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });