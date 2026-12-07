import type { TFunction } from 'i18next';

export function translateCategory(
  category: { slug: string; name: string },
  t: TFunction
): string {
  const key = `home.categories.${category.slug}`;
  const translated = t(key, { defaultValue: '' });
  return translated || category.name;
}