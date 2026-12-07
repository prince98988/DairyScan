import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBarcodeCatalog, type BarcodeCatalogEntry } from '@/lib/api';

const STORAGE_KEY = 'dairyscan.barcode-catalog';
let catalogByBarcode: Record<string, string> | null = null;

export async function loadLocalBarcodeCatalog() {
  if (catalogByBarcode) return catalogByBarcode;
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    catalogByBarcode = saved ? JSON.parse(saved) as Record<string, string> : {};
  } catch {
    catalogByBarcode = {};
  }
  return catalogByBarcode;
}

export async function saveLocalBarcodeCatalog(entries: BarcodeCatalogEntry[]) {
  const nextCatalog = Object.fromEntries(entries.map(({ barcode, name }) => [barcode, name]));
  catalogByBarcode = nextCatalog;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextCatalog));
  } catch {
    // Keep the in-memory copy available for this app session if device storage is full.
  }
  return nextCatalog;
}

export async function refreshLocalBarcodeCatalog() {
  try {
    const { entries } = await getBarcodeCatalog();
    await saveLocalBarcodeCatalog(entries);
    return true;
  } catch {
    return false;
  }
}

export async function addLocalBarcodeCatalogEntry(entry: BarcodeCatalogEntry) {
  const current = await loadLocalBarcodeCatalog();
  await saveLocalBarcodeCatalog([...Object.entries(current).filter(([barcode]) => barcode !== entry.barcode).map(([barcode, name]) => ({ barcode, name })), entry]);
}
