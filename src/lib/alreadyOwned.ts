import { ApiError } from '@/api/client';

export type PurchaseType = 'paid' | 'first_lead_free' | 'winback_free' | 'free';

export type AlreadyOwnedInfo = {
  alreadyOwned: true;
  purchaseId: string;
  message: string;
  isFreeLead?: boolean;
  purchaseType?: PurchaseType;
};

export const ALREADY_OWNED_MESSAGE = 'This lead is already yours';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') return null;
  return value as Record<string, unknown>;
}

function purchaseTypeOf(value: unknown): PurchaseType | undefined {
  if (value === 'paid' || value === 'first_lead_free' || value === 'winback_free' || value === 'free') {
    return value;
  }
  return undefined;
}

/** Read alreadyOwned from a 200 body, a 409 body, or an ApiError. */
export function readAlreadyOwned(source: unknown): AlreadyOwnedInfo | null {
  const root = source instanceof ApiError ? asRecord(source.body) : asRecord(source);
  if (!root) return null;
  const nested = asRecord(root.body);
  const data = nested && (nested.alreadyOwned === true || nested.already_owned === true) ? nested : root;
  const flagged = data.alreadyOwned === true || data.already_owned === true;
  if (!flagged) return null;
  const purchaseId = String(data.purchaseId ?? data.purchase_id ?? '').trim();
  const isFreeLead = data.isFreeLead === true || data.is_free_lead === true
    ? true
    : data.isFreeLead === false || data.is_free_lead === false
      ? false
      : undefined;
  return {
    alreadyOwned: true,
    purchaseId,
    message: typeof data.message === 'string' && data.message.trim()
      ? data.message.trim()
      : ALREADY_OWNED_MESSAGE,
    isFreeLead,
    purchaseType: purchaseTypeOf(data.purchaseType ?? data.purchase_type),
  };
}

export function purchaseIdFrom(source: unknown): string | null {
  const data = asRecord(source);
  if (!data) return null;
  const id = String(data.purchaseId ?? data.purchase_id ?? '').trim();
  return id || null;
}
