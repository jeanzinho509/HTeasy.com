import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Product } from '../types';

const STORAGE_KEY = '@hteasy:recentlyViewed';
const MAX_ITEMS = 10;

export async function getRecentlyViewed(): Promise<Product[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addRecentlyViewed(product: Product): Promise<void> {
  try {
    const current = await getRecentlyViewed();
    const filtered = current.filter((item) => item.id !== product.id);
    const next = [product, ...filtered].slice(0, MAX_ITEMS);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignora falha de escrita
  }
}