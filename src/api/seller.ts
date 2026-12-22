/**
 * Seller APIs used by the standalone app.
 *
 * Existing:
 *   GET/PATCH /api/provider/sms
 *   POST      /api/provider/sms/enable
 *   GET/POST  /api/provider/services   (cookie-only today)
 *   GET       /api/provider/hot-areas  (cookie-only today)
 *   GET       /api/provider/api-keys   (cookie-only today)
 *   GET       /api/provider/leads
 */
import { request, requestOptional } from './client';

export type SmsChannel = {
  phone_number?: string | null;
  default_price_cents?: number | null;
  category_prices?: Record<string, number> | null;
  active?: boolean;
  monthly_fee_cents?: number;
  sender_allowlist?: string[] | null;
};

export type ProviderSmsState = {
  channel: SmsChannel | null;
  messages: { id: string; direction: string; body: string; created_at: string }[];
  categories: string[];
  all_categories: string[];
  earnings_cents: number;
  monthly_fee_cents: number;
};

export type ProviderService = { category: string; area_ids: string[] };

export const sellerApi = {
  sms: () => request<ProviderSmsState>('/api/provider/sms'),
  enableSms: () => request<{ channel: SmsChannel; charged_cents?: number; free_until?: string }>(
    '/api/provider/sms/enable',
    { method: 'POST', body: '{}' },
  ),
  updateSms: (body: Record<string, unknown>) =>
    request<ProviderSmsState>('/api/provider/sms', { method: 'PATCH', body: JSON.stringify(body) }),

  services: () => requestOptional<ProviderService[]>('/api/provider/services'),
  saveServices: (services: ProviderService[]) =>
    request<{ ok?: boolean }>('/api/provider/services', {
      method: 'POST',
      body: JSON.stringify({ services }),
    }),

  hotAreas: () => requestOptional<any>('/api/provider/hot-areas'),
  apiKeys: () => requestOptional<any>('/api/provider/api-keys'),

  completeOnboarding: (body: {
    firstName: string;
    lastName: string;
    companyName?: string;
    phone?: string;
    services?: { category: string; area_ids: string[] }[];
  }) => request<{ ok: boolean }>('/api/provider/onboarding', { method: 'POST', body: JSON.stringify(body) }),
};
