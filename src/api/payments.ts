/**
 * Per-lead payment API.
 *
 * Existing:
 *   POST /api/leads/:id/unlock       — wallet credits
 *   POST /api/leads/:id/card-intent  — PaymentSheet (server currently caps intro
 *                                     purchases; the client does NOT assume a cap)
 *
 * The server decides eligibility. card_intro_exhausted is handled as a normal
 * payment error if an older backend still returns it.
 */
import { request } from './client';

export type CardIntent = {
  clientSecret: string;
  ephemeralKey: string;
  customerId: string;
  publishableKey: string | null;
  purchaseId: string;
  amountCents: number;
  introRemaining?: number;
  method?: string;
  paymentIntentId?: string;
  paymentMethods?: string[];
};

export type CardIntentStatus = {
  purchaseId: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  amountCents: number;
  failureReason: string | null;
  leadGone: boolean;
  message: string | null;
};

export const leadPaymentsApi = {
  createCardIntent: (leadId: string, method?: 'card' | 'cashapp') =>
    request<CardIntent>(`/api/leads/${leadId}/card-intent`, {
      method: 'POST',
      body: JSON.stringify(method ? { method } : {}),
    }),

  pollCardIntent: async (leadId: string, purchaseId: string) => {
    const raw = await request<CardIntentStatus & { failure_reason?: string | null }>(
      `/api/leads/${leadId}/card-intent?purchaseId=${encodeURIComponent(purchaseId)}`,
    );
    return { ...raw, failureReason: raw.failureReason ?? raw.failure_reason ?? null };
  },

  unlockWithWallet: (leadId: string) =>
    request<{ success: boolean; purchase_id: string }>(`/api/leads/${leadId}/unlock`, { method: 'POST' }),
};
