import { Platform } from 'react-native';

export type BuyerPayMethod = 'applepay' | 'googlepay' | 'cashapp' | 'card';

const BANK = new Set(['bank', 'ach', 'us_bank_account', 'bank_account']);

/**
 * Buyer checkout methods. Bank / ACH is never offered.
 * If the backend sends paymentMethods, only those methods are shown.
 * If the field is absent, default to platform wallet, Cash App, and card.
 */
export function buyerPayMethods(raw: unknown): BuyerPayMethod[] {
  const fallback: BuyerPayMethod[] = [
    Platform.OS === 'ios' ? 'applepay' : 'googlepay',
    'cashapp',
    'card',
  ];
  if (!Array.isArray(raw)) return fallback;
  const allowed = new Set<BuyerPayMethod>();
  for (const item of raw) {
    const key = String(item ?? '').trim().toLowerCase();
    if (!key || BANK.has(key)) continue;
    if (key === 'applepay' || key === 'apple_pay') allowed.add('applepay');
    else if (key === 'googlepay' || key === 'google_pay') allowed.add('googlepay');
    else if (key === 'cashapp' || key === 'cash_app') allowed.add('cashapp');
    else if (key === 'card') allowed.add('card');
  }
  return fallback.filter((method) => allowed.has(method));
}

export function paymentMethodsFrom(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object') return undefined;
  const row = payload as Record<string, unknown>;
  return row.paymentMethods ?? row.payment_methods;
}
