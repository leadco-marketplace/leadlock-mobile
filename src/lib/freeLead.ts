import type { PurchaseType } from '@/lib/alreadyOwned';

type FreeLeadFields = {
  isFreeLead?: boolean | null;
  is_free_lead?: boolean | null;
  purchaseType?: PurchaseType | string | null;
  purchase_type?: PurchaseType | string | null;
};

/** True when the backend marked this purchase as a free/promo claim.
 *  Missing fields (older backends) return false so paid labels stay. */
export function isFreeLeadPurchase(lead: FreeLeadFields | null | undefined): boolean {
  if (!lead) return false;
  if (lead.isFreeLead === true || lead.is_free_lead === true) return true;
  const type = lead.purchaseType ?? lead.purchase_type;
  return type === 'first_lead_free' || type === 'winback_free' || type === 'free';
}
