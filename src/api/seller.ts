/**
 * Seller APIs used by the standalone app.
 *
 * Existing:
 *   GET/PATCH /api/provider/sms
 *   POST      /api/provider/sms/enable
 *   GET/POST  /api/provider/services   (cookie-only today)
 *   GET       /api/provider/hot-areas  (cookie-only today)
 *   GET       /api/provider/api-keys
 *   GET       /api/provider/landing-pages
 *   GET       /api/provider/leads
 *
 * On backend `cursor/mobile-standalone-pay-aacd` these GET routes use
 * getMobileUser (Bearer). If a deploy is still cookie-only, callers surface
 * the 401 instead of inventing keys or pages.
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

export type ProviderApiKey = {
  id: string;
  label: string;
  key_prefix: string;
  category: string;
  default_price_cents?: number;
  auto_publish?: boolean;
  created_at?: string;
  last_used_at?: string | null;
  service_areas?: { name?: string } | null;
};

export type ProviderLandingPage = {
  id: string;
  slug: string;
  business_name: string;
  headline?: string | null;
  active?: boolean;
  view_count?: number;
  created_at?: string;
};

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
  deleteService: (category: string) =>
    request<{ ok?: boolean }>(`/api/provider/services?category=${encodeURIComponent(category)}`, {
      method: 'DELETE',
    }),

  hotAreas: () => requestOptional<any>('/api/provider/hot-areas'),
  apiKeys: () => request<{ keys: ProviderApiKey[] }>('/api/provider/api-keys'),
  landingPages: () => request<{ pages: ProviderLandingPage[] }>('/api/provider/landing-pages'),

  completeOnboarding: (body: {
    firstName: string;
    lastName: string;
    companyName?: string;
    phone?: string;
    services?: { category: string; area_ids: string[] }[];
  }) => request<{ ok: boolean }>('/api/provider/onboarding', { method: 'POST', body: JSON.stringify(body) }),
};
