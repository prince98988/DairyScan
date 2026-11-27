import type { Bill } from '@/lib/api';

let currentBill: Bill | null = null;

export function setCurrentBill(bill: Bill) {
  currentBill = bill;
}

export function getCurrentBill() {
  return currentBill;
}
