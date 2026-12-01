import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const INITIAL_CATEGORIES = [
  { name: 'Elektwonik', slug: 'electronics' },
  { name: 'Mòd', slug: 'fashion' },
  { name: 'Kay', slug: 'home' },
  { name: 'Espò', slug: 'sports' },
];

async function main() {
  for (const category of INITIAL_CATEGORIES) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name },
      create: category,
    });
  }

  console.log('Kategori inisyal yo kreye avèk siksè.');
}

main()
  .catch((err) => {
    console.error('Erè pandan seed la:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });