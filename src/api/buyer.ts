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
import { ApiError, request, requestOptional } from './client';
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

export type BuyerStatsRange = '30d' | '90d' | '12m' | 'all';

export type BuyerStatsPoint = {
  period: string;
  spentCents: number;
  revenueCents: number;
  bought: number;
  won: number;
};

export type BuyerStats = {
  leadsBought: number;
  spentCents: number;
  wonCount: number;
  lostCount: number;
  unmarkedCount: number;
  closeRate: number;
  revenueCents: number;
  netCents: number;
  /** Null when spentCents is 0. */
  roi: number | null;
  series: BuyerStatsPoint[];
};

export type PurchaseOutcomeRating = {
  thumb: 'up' | 'down';
  reasonCode: string;
  notes?: string;
};

export type PurchaseOutcomeResponse = {
  purchaseId: string;
  job_outcome: 'won' | 'lost';
  job_revenue_cents: number | null;
  job_marked_at: string;
  rating: null | { ok: true } | { ok: false; error: 'already_rated' };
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

  /**
   * Clear a saved job result. Proposed contract until the web route exists:
   * DELETE /api/purchases/:id/outcome → { purchaseId, job_outcome: null, job_revenue_cents: null, job_marked_at: null, cleared: true }
   */
  clearOutcome: (purchaseId: string) =>
    request<{
      purchaseId: string;
      job_outcome: null;
      job_revenue_cents: null;
      job_marked_at: null;
      cleared: true;
    }>(`/api/purchases/${encodeURIComponent(purchaseId)}/outcome`, { method: 'DELETE' }),

  /** Private job result. revenueCents is sent only with outcome 'won'. */
  markOutcome: (
    purchaseId: string,
    body: {
      outcome: 'won' | 'lost';
      revenueCents?: number;
      rating?: PurchaseOutcomeRating;
    },
  ) => {
    const payload: {
      outcome: 'won' | 'lost';
      revenueCents?: number;
      rating?: PurchaseOutcomeRating;
    } = { outcome: body.outcome };
    if (body.outcome === 'won' && body.revenueCents != null) {
      const cents = Math.round(body.revenueCents);
      if (!Number.isFinite(cents) || cents < 0) {
        throw new ApiError('Enter a valid amount.', 400, 'invalid_revenue', null);
      }
      payload.revenueCents = cents;
    }
    if (body.rating) payload.rating = body.rating;
    return request<PurchaseOutcomeResponse>(`/api/purchases/${encodeURIComponent(purchaseId)}/outcome`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /** Null when the stats route is missing or the migration is not applied yet (404/405/500). */
  stats: async (range: BuyerStatsRange = '30d'): Promise<BuyerStats | null> => {
    try {
      return await request<BuyerStats>(`/api/buyer/stats?range=${encodeURIComponent(range)}`);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 500)) return null;
      throw e;
    }
  },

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
