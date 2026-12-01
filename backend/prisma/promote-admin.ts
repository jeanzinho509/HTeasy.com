import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error('Uso: npx tsx prisma/promote-admin.ts email@exemplo.com');
    process.exit(1);
  }

  const user = await prisma.user.update({
    where: { email },
    data: { role: 'ADMIN' },
    select: { id: true, name: true, email: true, role: true },
  });

  console.log('Itilizatè a vin ADMIN:', user);
}

main()
  .catch((err) => {
    console.error('Erè:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });