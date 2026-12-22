/**
 * Buyer APIs for dashboard parity.
 *
 * Existing:
 *   POST /api/disputes                         (cookie-only today)
 *   GET/POST /api/leads/:id/release-no-answer  (Bearer)
 *   GET/POST/PATCH/DELETE /api/buyer/auto-buy-rules  (cookie-only)
 *   GET/POST /api/buyer/availability           (cookie-only)
 *
 * Assumed:
 *   GET /api/buyer/call-stats  — web /call-stats is SSR-only today
 */
import { request, requestOptional } from './client';
import { leadsApi, type PurchasedLead } from '@/lib/api';

export type CallStats = {
  purchased: number;
  connected: number;
  booked: number;
  noAnswer: number;
  connectRate: number;
  bookRate: number;
  leads: {
    id: string;
    leadCode?: string | null;
    category: string;
    city?: string;
    outcome?: string | null;
    purchasedAt: string;
  }[];
};

export type AutoBuyRule = {
  id: string;
  category: string;
  area_id: string | null;
  max_price_cents: number | null;
  is_active: boolean;
  created_at?: string;
  service_areas?: { name?: string; city?: string; state?: string } | null;
};

export const buyerApi = {
  dispute: (body: { leadId: string; purchaseId: string; reasonCode: string; note?: string }) =>
    request<{ id: string }>('/api/disputes', { method: 'POST', body: JSON.stringify(body) }),

  releaseNoAnswerStatus: (leadId: string) =>
    request<{
      enabled: boolean;
      eligible?: boolean;
      attempts?: number;
      threshold?: number;
      connected?: boolean;
      released?: boolean;
      saveUsed?: boolean;
      deadline?: string | null;
    }>(`/api/leads/${leadId}/release-no-answer`),

  releaseNoAnswer: (leadId: string) =>
    request<{ ok?: boolean; released?: boolean; refunded?: boolean }>(
      `/api/leads/${leadId}/release-no-answer`,
      { method: 'POST', body: '{}' },
    ),

  autoBuyRules: () => requestOptional<AutoBuyRule[]>('/api/buyer/auto-buy-rules'),
  createAutoBuyRule: (body: { category: string; area_id?: string | null; max_price_cents?: number | null }) =>
    request<AutoBuyRule>('/api/buyer/auto-buy-rules', { method: 'POST', body: JSON.stringify(body) }),
  toggleAutoBuyRule: (id: string, is_active: boolean) =>
    request<{ ok?: boolean }>(`/api/buyer/auto-buy-rules?id=${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active }),
    }),
  deleteAutoBuyRule: (id: string) =>
    request<{ ok?: boolean }>(`/api/buyer/auto-buy-rules?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),

  availability: () => requestOptional<{ is_available: boolean }>('/api/buyer/availability'),
  setAvailability: (is_available: boolean) =>
    request<{ is_available: boolean }>('/api/buyer/availability', {
      method: 'POST',
      body: JSON.stringify({ is_available }),
    }),

  async callStats(): Promise<CallStats> {
    const remote = await requestOptional<any>('/api/buyer/call-stats?days=30');
    if (remote?.window || remote?.allTime) {
      const window = remote.window ?? remote.allTime;
      const total = Number(window.totalCalls ?? 0);
      const connected = Number(window.connectedCalls ?? 0);
      return {
        purchased: total,
        connected,
        booked: 0,
        noAnswer: Math.max(0, total - connected),
        connectRate: total ? connected / total : 0,
        bookRate: 0,
        leads: (remote.recent ?? []).map((c: any) => ({
          id: c.id,
          category: c.status ?? 'Call',
          outcome: c.durationSeconds ? `${c.durationSeconds}s` : c.status,
          purchasedAt: c.startedAt,
        })),
      };
    }

    const leads = await leadsApi.getPurchased();
    return deriveCallStats(leads);
  },
};

function deriveCallStats(leads: PurchasedLead[]): CallStats {
  const purchased = leads.length;
  let connected = 0;
  let booked = 0;
  let noAnswer = 0;
  for (const l of leads) {
    const o = (l.call_outcome ?? '').toLowerCase();
    if (['connected', 'job_booked', 'appointment_scheduled', 'callback_requested', 'interested'].includes(o)) connected += 1;
    if (['job_booked', 'appointment_scheduled', 'booked'].includes(o)) booked += 1;
    if (['no_answer', 'voicemail'].includes(o)) noAnswer += 1;
  }
  return {
    purchased,
    connected,
    booked,
    noAnswer,
    connectRate: purchased ? connected / purchased : 0,
    bookRate: purchased ? booked / purchased : 0,
    leads: leads.map((l) => ({
      id: l.id,
      leadCode: l.lead_code,
      category: l.service_category,
      city: l.city,
      outcome: l.call_outcome,
      purchasedAt: l.purchased_at,
    })),
  };
}
