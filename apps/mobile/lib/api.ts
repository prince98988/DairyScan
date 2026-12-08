import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

const webStorageKey = (key: string) => `dairyscan:${key}`;

async function getStoredValue(key: string) {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(webStorageKey(key));
  }
  return SecureStore.getItemAsync(key);
}

async function setStoredValue(key: string, value: string) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.localStorage.setItem(webStorageKey(key), value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteStoredValue(key: string) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.localStorage.removeItem(webStorageKey(key));
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export type Product = {
  productId: string;
  barcode: string;
  name: string;
  brand: string;
  category: string;
  description: string;
  shelfLifeDays: number | null;
  unitPrice: number | null;
};
export type NewProduct = Pick<Product, 'barcode' | 'name' | 'brand' | 'category' | 'description' | 'shelfLifeDays' | 'unitPrice'> & { quantity: number };
export type BarcodeCatalogEntry = { barcode: string; name: string };

export type InventoryItem = Product & { quantity: number; updatedAt: string };
export type ScanRecord = { id: number; barcode: string; scannedAt: string; product: Product | null };
export type UserRole = 'admin' | 'shopkeeper';
export type ManagedAccount = {
  id: string;
  username: string;
  role: UserRole;
  shopkeeperName: string;
  shopLocation: string;
  createdAt: string;
};
export type AuthUser = { id: string; username: string; role: UserRole; isAdmin: boolean; shopkeeperName?: string; shopLocation?: string };
export type BillItem = {
  barcode: string;
  name: string;
  brand: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  remainingQuantity: number;
};
export type Bill = { generatedAt: string; currency: 'INR'; items: BillItem[]; total: number };
export type AnalyticsPeriod = 'today' | '7d' | '30d' | 'all';
export type Analytics = {
  period: AnalyticsPeriod;
  scope: 'all' | 'own';
  salesCount: number;
  revenue: number;
  unitsSold: number;
  currentStockUnits: number;
  lowStockCount: number;
  lowStockThreshold: number;
  topProducts: Array<{ name: string; unitsSold: number; revenue: number }>;
  lowStockProducts: Array<{ name: string; quantity: number }>;
};

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const TOKEN_KEY = 'dairyscan.auth-token';
const USER_KEY = 'dairyscan.auth-user';

export async function getAuthToken() {
  return getStoredValue(TOKEN_KEY);
}

export async function storeAuthToken(token: string | null) {
  if (token) await setStoredValue(TOKEN_KEY, token);
  else {
    await deleteStoredValue(TOKEN_KEY);
    await deleteStoredValue(USER_KEY);
  }
}

export async function getStoredAuthUser() {
  const value = await getStoredValue(USER_KEY);
  return value ? JSON.parse(value) as AuthUser : null;
}

export async function storeAuthUser(user: AuthUser | null) {
  if (user) await setStoredValue(USER_KEY, JSON.stringify(user));
  else await deleteStoredValue(USER_KEY);
}

async function request<T>(path: string, init?: RequestInit, auth = true): Promise<T> {
  const token = auth ? await getAuthToken() : null;
  const hasJsonBody = typeof init?.body === 'string';
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...(hasJsonBody ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export async function login(username: string, password: string) {
  const result = await request<{ token: string; user: AuthUser }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  }, false);
  await storeAuthToken(result.token);
  await storeAuthUser(result.user);
  return result.user;
}

export async function searchProducts(query: string) {
  return request<{ products: Product[] }>(`/products?q=${encodeURIComponent(query)}`);
}

export function getProduct(barcode: string) {
  return request<{ product: Product }>(`/products/${encodeURIComponent(barcode)}`);
}

export function getInventory() {
  return request<{ products: InventoryItem[] }>('/inventory');
}

export function getBarcodeCatalog() {
  return request<{ entries: BarcodeCatalogEntry[] }>('/catalog/barcodes');
}

export function saveBarcodeCatalogEntry(entry: BarcodeCatalogEntry) {
  return request<{ entry: BarcodeCatalogEntry }>('/admin/barcodes', {
    method: 'POST',
    body: JSON.stringify(entry),
  });
}

export function updateBarcodeCatalogEntry(currentBarcode: string, entry: BarcodeCatalogEntry) {
  return request<{ entry: BarcodeCatalogEntry }>(`/admin/barcodes/${encodeURIComponent(currentBarcode)}`, {
    method: 'PUT',
    body: JSON.stringify(entry),
  });
}

export function deleteBarcodeCatalogEntry(barcode: string) {
  return request<{ barcode: string; deleted: boolean }>(`/admin/barcodes/${encodeURIComponent(barcode)}`, {
    method: 'DELETE',
  });
}

export async function importBarcodeWorkbook(file: { uri: string; name: string; mimeType?: string | null }) {
  const mimeType = file.mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  // React Native's fetch FormData support can send a picked URI as a plain form
  // value on some Android document providers. Expo's native uploader streams
  // the URI as an actual multipart file part, which Multer can reliably read.
  if (Platform.OS !== 'web') {
    const token = await getAuthToken();
    const response = await FileSystem.uploadAsync(`${API_URL}/admin/barcodes/import`, file.uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'file',
      mimeType,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const body = JSON.parse(response.body || '{}') as { error?: string; saved?: number };
    if (response.status < 200 || response.status >= 300) {
      throw new Error(body.error ?? `Request failed (${response.status})`);
    }
    return body as { saved: number };
  }

  const form = new FormData();
  form.append('file', { uri: file.uri, name: file.name, type: mimeType } as unknown as Blob);
  return request<{ saved: number }>('/admin/barcodes/import', { method: 'POST', body: form });
}

export function generateBill(items: Array<{ barcode: string; quantity: number; unitPrice?: number }>) {
  return request<{ bill: Bill }>('/checkout', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

export function addInventoryProduct(barcode: string, quantity = 1) {
  return request<{ product: Product; quantity: number }>(`/inventory/${encodeURIComponent(barcode)}/add`, {
    method: 'POST',
    body: JSON.stringify({ quantity }),
  });
}

export function setInventoryQuantity(barcode: string, quantity: number) {
  return request<{ barcode: string; quantity: number }>(`/inventory/${encodeURIComponent(barcode)}`, {
    method: 'PUT',
    body: JSON.stringify({ quantity }),
  });
}

export function getScanHistory() {
  return request<{ scans: ScanRecord[] }>('/scans');
}

export function getAnalytics(period: AnalyticsPeriod) {
  return request<Analytics>(`/analytics?period=${period}`);
}

export function createAccount(account: { username: string; password: string; role: UserRole; shopkeeperName: string; shopLocation: string }) {
  return request<{ user: ManagedAccount }>('/admin/accounts', {
    method: 'POST',
    body: JSON.stringify(account),
  });
}

export function getAccounts() {
  return request<{ users: ManagedAccount[] }>('/admin/accounts');
}

export function updateAccount(id: string, account: { username: string; role: UserRole; shopkeeperName: string; shopLocation: string; password?: string }) {
  return request<{ user: ManagedAccount }>(`/admin/accounts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(account),
  });
}

export function deleteAccount(id: string) {
  return request<{ id: string; deleted: boolean }>(`/admin/accounts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function createProduct(product: NewProduct) {
  return request<{ product: Product; quantity: number }>('/products', {
    method: 'POST',
    body: JSON.stringify(product),
  });
}
