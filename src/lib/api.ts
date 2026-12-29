import { BASE, authHeaders, request } from '@/api/client';

export { BASE, authHeaders };

// ── Leads ─────────────────────────────────────────────────────────────────
export type Lead = {
  id: string;
  lead_code?: string | null;
  /** "2019 BMW X7" for automotive leads — public, shown pre-purchase. */
  vehicle?: string | null;
  service_category: string;
  job_type: string;
  city: string;
  state: string;
  zip_code?: string | null;
  nationwide: boolean;
  status: string;
  price_cents: number;
  buyer_price_cents?: number;
  public_summary: string | null;
  created_at: string;
  published_at: string | null;
  sold_at: string | null;
  quality_score?: number | null;
  metadata?: Record<string, unknown> | null;
  // Proximity fields — present when buyer location was sent to the API
  distance_miles?: number | null;
  distance_minutes?: number | null;
  // True when this lead matches the buyer's alert preferences (computed
  // server-side with the same logic as the alert engine). Drives "My Matches".
  is_match?: boolean;
  // True when the signed-in buyer is still eligible for their FIRST FREE lead
  // AND this lead is fully covered — the card/unlock modal shows a green FREE
  // with the struck price so they aren't scared off by a price they won't pay.
  first_lead_free?: boolean;
  // Lead shelf life (computed server-side). is_stale = past its useful-by window;
  // requires_ack = stale AND an emergency lead (lockout/tow/active leak) → the
  // unlock modal shows a flickering warning + a confirm step. Nothing is hidden.
  is_stale?: boolean;
  requires_ack?: boolean;
  shelf_tier?: string;
  // Provider AI score fields
  provider_ai_score?: number | null;
  provider_ai_answer_rate?: number | null;
  provider_ai_calls_analyzed?: number | null;
  /** Anonymous, stable per-provider badge (color + two-word codename).
   *  Replaces the real company name — buyers never see the provider's identity. */
  provider_badge?: { codename: string; color: string; colorName: string } | null;
};

export type PurchasedLead = Lead & {
  purchase_id: string;
  purchased_at: string;
  /** Composed one-line job summary + the customer's labeled answers (from /api/my-leads). */
  summary?: string | null;
  job_details?: { label: string; value: string }[];
  contact_name: string | null;
  contact_phone: string | null;
  /** Optional alternate customer number — masked/revealed like the primary. */
  contact_phone_alt?: string | null;
  /** Whether a second number exists (so the UI can offer "call alternate" even while masked). */
  has_phone_alt?: boolean;
  contact_email: string | null;
  /** Exact street address — revealed with the other details on a validated
   *  final sale (or when the window ends); null while details are hidden. */
  exact_address?: string | null;
  /** true while the customer's general contact (name/email/address) is withheld —
   *  contact_name is the customer's first name only. Opens on a final sale. */
  contact_hidden?: boolean;
  /** true while the PHONE specifically is still masked. A validated final sale
   *  (trust_status 'verified') reveals it along with everything else. */
  phone_hidden?: boolean;
  contact_reveals_at?: string | null;
  /** Trust-engine status: 'verified' = final sale, no dispute (buyer owns the
   *  lead — all details revealed, dispute/signal panel hidden). */
  trust_status?: 'verified' | 'flagged_pending' | 'awaiting_recall' | 'confirmed_fake' | null;
  /** Latest AI call analysis for this purchase (null until a call is analyzed).
   *  call_analysis_status: transcribing | analyzing | done | failed */
  call_outcome?: string | null;
  call_outcome_summary?: string | null;
  call_analysis_status?: string | null;
  private_notes: string | null;
  // Aging: true once the lead passes the phone-expiry window. All info is kept
  // for the buyer's records, but the phone number has been removed.
  is_old?: boolean;
  phone_scrubbed_at?: string | null;
  /** Buyer job result from GET /api/my-leads. Null when unmarked or the table is not present yet. */
  job_outcome?: 'won' | 'lost' | null;
  job_revenue_cents?: number | null;
  job_marked_at?: string | null;
  /** Buyer report on this purchase. Null when none, or the reports table is not present yet. */
  report_status?: string | null;
  report_reason?: string | null;
  /** True for promo claims and any $0 purchase. Missing on older backends. */
  isFreeLead?: boolean;
  is_free_lead?: boolean;
  purchaseType?: 'paid' | 'first_lead_free' | 'winback_free' | 'free';
  purchase_type?: 'paid' | 'first_lead_free' | 'winback_free' | 'free';
};

export type FeedFallback = {
  reason?: string;
  scope?: string;
  firstLeadFree?: boolean;
  leads: Lead[];
};

export type LiveFeedPayload = {
  leads: Lead[];
  fallback: FeedFallback | null;
};

export type UnlockResult = {
  success?: boolean;
  purchase_id?: string;
  purchaseId?: string;
  alreadyOwned?: boolean;
  already_owned?: boolean;
  message?: string;
  isFreeLead?: boolean;
  purchaseType?: 'paid' | 'first_lead_free' | 'winback_free' | 'free';
};

function asLeadArray(value: unknown): Lead[] {
  return Array.isArray(value) ? value as Lead[] : [];
}

function normalizeLiveFeed(raw: unknown): LiveFeedPayload {
  if (Array.isArray(raw)) return { leads: raw as Lead[], fallback: null };
  if (!raw || typeof raw !== 'object') return { leads: [], fallback: null };
  const body = raw as { leads?: unknown; fallback?: unknown };
  const fallbackRaw = body.fallback && typeof body.fallback === 'object'
    ? body.fallback as { reason?: string; scope?: string; firstLeadFree?: boolean; leads?: unknown }
    : null;
  const fallbackLeads = fallbackRaw ? asLeadArray(fallbackRaw.leads) : [];
  return {
    leads: asLeadArray(body.leads),
    fallback: fallbackRaw && fallbackLeads.length > 0
      ? {
          reason: fallbackRaw.reason,
          scope: fallbackRaw.scope,
          firstLeadFree: fallbackRaw.firstLeadFree,
          leads: fallbackLeads,
        }
      : null,
  };
}

export type BuyerLocation = { lat: number; lng: number } | null;

export const leadsApi = {
  getLive: async (location?: BuyerLocation, opts?: { matched?: boolean; category?: string }) => {
    const feed = await leadsApi.getLiveFeed(location, opts);
    return feed.leads;
  },
  getLiveFeed: async (
    location?: BuyerLocation,
    opts?: { matched?: boolean; category?: string; includeFallback?: boolean },
  ): Promise<LiveFeedPayload> => {
    // matched=1 scopes to the buyer's own categories server-side (a locksmith
    // never loads insurance leads) so the feed stays light at scale.
    const p = new URLSearchParams();
    if (location) { p.set('buyer_lat', String(location.lat)); p.set('buyer_lng', String(location.lng)); }
    if (opts?.category) p.set('category', opts.category);
    else if (opts?.matched) p.set('matched', '1');
    if (opts?.includeFallback) p.set('include_fallback', '1');
    const qs = p.toString();
    const raw = await request<Lead[] | LiveFeedPayload>(`/api/leads${qs ? `?${qs}` : ''}`);
    return normalizeLiveFeed(raw);
  },
  // Append a cache-busting timestamp so iOS NSURLSession never serves a stale
  // cached response for this URL.  Without this, the pre-unlock My Leads list
  // is returned from cache even after a new purchase is created, causing the
  // newly purchased lead to be invisible on the My Leads tab.
  getPurchased: () => request<PurchasedLead[]>(`/api/my-leads?_t=${Date.now()}`),
  /** Fetch the single purchase for a specific lead after unlock (uses purchase_id for direct lookup) */
  getPurchaseByPurchaseId: (purchaseId: string) =>
    request<PurchasedLead[]>(`/api/my-leads?purchase_id=${encodeURIComponent(purchaseId)}`),
  /** Full call log for a purchase — every bridge call + its AI analysis. */
  getCalls: (purchaseId: string) =>
    request<CallLogEntry[]>(`/api/my-leads/calls?purchase_id=${encodeURIComponent(purchaseId)}`),
  /** Recordings for a purchased lead — duration, direction, proxied audio URL, optional transcript. */
  getRecordings: (opts: { leadId?: string; purchaseId?: string }) => {
    const q = opts.leadId
      ? `lead_id=${encodeURIComponent(opts.leadId)}`
      : `purchase_id=${encodeURIComponent(opts.purchaseId ?? '')}`;
    return request<LeadRecordingsResponse>(`/api/my-leads/recordings?${q}`);
  },
  unlock: (id: string)                 => request<UnlockResult>(`/api/leads/${id}/unlock`, { method: 'POST' }),
};

// ── Report a lead ─────────────────────────────────────────────────────────────
// A report never refunds and never reopens a dispute. Allowed for 30 days after
// purchase, including after the sale is final. One report per purchase.
// Backend: POST /api/purchases/:id/report
export const PURCHASE_REPORT_REASONS = [
  { code: 'customer_unreachable_after_appointment', label: 'Customer stopped answering after booking' },
  { code: 'staged_or_fake_customer', label: 'Looks staged or fake' },
  { code: 'wrong_or_mismatched_info', label: 'Wrong or mismatched info' },
  { code: 'duplicate_or_resold', label: 'Duplicate or resold lead' },
  { code: 'other', label: 'Other' },
] as const;

export type PurchaseReportReason = (typeof PURCHASE_REPORT_REASONS)[number]['code'];

export const REPORT_NOTES_MAX = 1000;

export const reportsApi = {
  report: (purchaseId: string, data: { reason: PurchaseReportReason; notes?: string }) =>
    request<{ id: string; status: string }>(`/api/purchases/${encodeURIComponent(purchaseId)}/report`, {
      method: 'POST',
      body: JSON.stringify({
        reason: data.reason,
        ...(data.notes ? { notes: data.notes } : {}),
      }),
    }),
};

// ── Call log ────────────────────────────────────────────────────────────────
export interface CallLogEntry {
  id: string;
  status: string;
  duration_seconds: number | null;
  started_at: string;
  ended_at: string | null;
  has_recording: boolean;
  analysis: {
    status: string;
    outcome: string | null;
    confidence: number | null;
    summary: string | null;
    appointment_details: string | null;
    transcript?: string | null;
  } | null;
}

export interface LeadRecording {
  call_id: string;
  status: string;
  duration_seconds: number | null;
  started_at: string;
  ended_at: string | null;
  direction: 'outbound' | 'callback' | 'unknown';
  audio_url: string;
  expires_at: string | null;
  transcript: string | null;
}

export interface LeadRecordingsResponse {
  lead_id: string;
  purchase_id: string;
  lead_code: string | null;
  recordings: LeadRecording[];
}

// ── In-app card / Apple Pay / Google Pay purchase ───────────────────────────
// Every lead may be paid with PaymentSheet. The server decides eligibility;
// the client does not assume a 3-lead intro cap.
export type CardIntent = {
  clientSecret:   string;
  ephemeralKey:   string;
  customerId:     string;
  publishableKey: string | null;
  purchaseId:     string;
  amountCents:    number;
  introRemaining?: number;
  method?: string;
  paymentIntentId?: string;
};

export const paymentsApi = {
  createCardIntent: (leadId: string, method?: 'card' | 'cashapp') =>
    request<CardIntent & { alreadyOwned?: boolean; already_owned?: boolean; message?: string }>(`/api/leads/${leadId}/card-intent`, {
      method: 'POST',
      body: JSON.stringify(method ? { method } : {}),
    }),
  createMobileUnlockCheckout: (leadId: string) =>
    request<CardIntent & { alreadyOwned?: boolean; already_owned?: boolean; message?: string; checkoutUrl?: string }>(
      `/api/leads/${leadId}/mobile-unlock-checkout`,
      { method: 'POST', body: '{}' },
    ),
};

// ── Lead Rating ───────────────────────────────────────────────────────────────
export type RatingThumb = 'up' | 'down';

export const THUMBS_DOWN_REASONS = [
  { code: 'disconnected',    label: 'Number disconnected or out of service' },
  { code: 'no_answer',       label: "Customer didn't answer after multiple attempts" },
  { code: 'never_requested', label: 'Customer said they never requested a quote' },
  { code: 'already_hired',   label: 'Customer already hired someone else' },
  { code: 'wrong_service',   label: 'Wrong service — lead was mislabeled' },
  { code: 'duplicate',       label: 'Duplicate — I already have this customer' },
  { code: 'wrong_location',  label: 'Address or location was wrong' },
  { code: 'incomplete_info', label: 'Lead info was incomplete or fake-looking' },
] as const;

export const THUMBS_UP_REASONS = [
  { code: 'booked',     label: 'Booked the job' },
  { code: 'interested', label: 'Customer answered and was genuinely interested' },
  { code: 'great_lead', label: 'Great lead — will buy from this provider again' },
] as const;

export const rateApi = {
  submit: (data: { leadId: string; thumb: RatingThumb; reasonCode: string; notes?: string }) =>
    request<{ ok: boolean }>('/api/leads/rate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

// ── Provider leads ─────────────────────────────────────────────────────────
export type ProviderLead = {
  id: string;
  lead_code?: string | null;    // 5-char unique ID, e.g. "A3K9Z"
  service_category: string;
  job_type: string;
  exact_address?: string | null; // street address (on-site trades)
  city: string;
  state: string;
  zip_code?: string | null;
  nationwide: boolean;
  status: string;
  price_cents: number;
  public_summary: string | null;
  created_at: string;
  published_at: string | null;
  sold_at?: string | null;      // when the lead was marked sold
  /** Latest AI call-analysis outcome for this lead (job_booked,
   *  appointment_scheduled, connected, callback_requested, declined,
   *  voicemail, no_answer) — null until a buyer's call is analyzed. */
  last_call_outcome?: string | null;
  last_call_outcome_at?: string | null;
  // Own-lead customer contact (the provider submitted these — editable)
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  /** Trust Engine state: verified (sale FINAL) | flagged_pending (fix window
   *  open — action needed NOW) | awaiting_recall (corrected, buyer must
   *  re-call) | confirmed_fake (reversed) | null. */
  trust_status?: 'verified' | 'flagged_pending' | 'awaiting_recall' | 'confirmed_fake' | null;
  trust_flag_reason?: string | null;
  trust_flag_deadline?: string | null;
  /** AI-review reasons an invalid lead was flagged — shown on the card so the
   *  provider knows what to fix before resubmitting. */
  flag_reasons?: string[] | null;
};

export const providerApi = {
  getSubmissions: ()                   => request<{ leads: ProviderLead[]; totalEarningsCents: number; soldCount: number; pendingCount: number; liveCount: number }>('/api/provider/leads'),
  updatePrice: (id: string, cents: number) =>
    request<ProviderLead>(`/api/provider/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ price_cents: cents }),
    }),
  /** Edit customer contact + description. Allowed even after the lead is
   *  sold (fixing a wrong number); sold-lead contact edits notify the buyer. */
  updateDetails: (id: string, fields: { customer_name?: string | null; customer_phone?: string | null; customer_email?: string | null; public_summary?: string | null; exact_address?: string | null; city?: string | null; state?: string | null; zip_code?: string | null; customer_lat?: number; customer_lng?: number; price_cents?: number }) =>
    request<{ ok: boolean }>(`/api/provider/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(fields),
    }),
  deleteLead: (id: string)             => request<{ success: boolean }>(`/api/provider/leads/${id}`, { method: 'DELETE' }),
  /** Respond to a trust flag WITHOUT editing: "the number is correct — buyer
   *  should try again". Opens the buyer's re-call window. */
  confirmFlagNumber: (id: string) =>
    request<{ ok: boolean; trustFlagCured?: boolean; recallMinutes?: number | null }>(`/api/provider/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ trust_confirm_number: true }),
    }),
  /** Re-run AI review on an edited invalid lead. published=true → it's live now;
   *  otherwise aiReasons/aiReason explain what's still wrong. */
  resubmit: (id: string) =>
    request<{ published: boolean; aiReasons?: string[]; aiReason?: string }>(`/api/provider/leads/${id}/resubmit`, {
      method: 'POST',
    }),
};

// ── Help & Support (in-app AI chat + escalation to a human ticket) ───────────
export type SupportMsg = { role: 'user' | 'assistant'; content: string };

export const supportApi = {
  /** Non-streaming AI support chat (Haiku). Returns a single reply. */
  chat: (messages: SupportMsg[]) =>
    request<{ reply: string }>('/api/mobile/support-chat', {
      method: 'POST',
      body: JSON.stringify({ messages }),
    }),
  /** Escalate to a human support ticket (emails/pushes admins). */
  report: (body: { name?: string; email?: string; topic: string; message: string }) =>
    request<{ ok: boolean }>('/api/support', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

// ── In-app lead chat (submit leads without a phone number) ───────────────────
export type LeadChatMessage = {
  id?: string;
  role: 'provider' | 'assistant';
  text: string;
  at?: string;
  kind?: string | null;
  leadId?: string | null;
};

export const leadChatApi = {
  /** Load the running submit-by-chat history. */
  history: () => request<{ messages: LeadChatMessage[] }>('/api/provider/lead-chat'),
  /** Send a message; returns the AI reply(ies) — asks and/or a submission confirmation. */
  send: (message: string) =>
    request<{ replies: { text: string; leadId: string | null }[] }>('/api/provider/lead-chat', {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),
};

// ── Per-lead reachability chat (tap-only chips; replaces signals) ────────────
export type ReachMessage = {
  id: string;
  sender: 'buyer' | 'provider';
  chip: string;
  label: string;
  at: string;
  mine: boolean;
};

export type ReachThread = {
  role: 'buyer' | 'provider';
  purchaseId: string | null;
  leadId: string | null;
  leadCode: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  providerBadge: { codename: string; color: string } | null;
  lastChip: string | null;
  resolved: boolean;
  messages: ReachMessage[];
};

export const reachApi = {
  /** Load the thread — buyer keys on their purchase, provider on the lead. */
  history: ({ purchaseId, leadId }: { purchaseId?: string; leadId?: string }) => {
    const qs = purchaseId
      ? `purchase_id=${encodeURIComponent(purchaseId)}`
      : `lead_id=${encodeURIComponent(leadId ?? '')}`;
    return request<ReachThread>(`/api/lead-chat?${qs}`);
  },
  /** Send one chip; returns the stored message + the new resolved state. */
  send: ({ purchaseId, leadId, chip }: { purchaseId?: string; leadId?: string; chip: string }) =>
    request<{ ok: boolean; message: ReachMessage; resolved: boolean }>('/api/lead-chat', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(purchaseId ? { purchase_id: purchaseId, chip } : { lead_id: leadId, chip }),
    }),
  /** Provider: unread reach-message counts, keyed by lead id. */
  unread: () => request<{ total: number; byLeadId: Record<string, number> }>('/api/lead-chat/unread'),
};

// ── Profile ────────────────────────────────────────────────────────────────
export type Profile = {
  id: string;
  email: string;
  role: 'buyer' | 'provider' | 'admin';
  full_name: string | null;
  phone: string | null;
  phone_verified?: boolean;
  phoneVerified?: boolean;
  onboarding_complete: boolean;
  /** Dual-role capabilities. Single-role accounts have exactly one true. */
  can_buy?: boolean;
  can_sell?: boolean;
  /** Buyer side finished onboarding (used to gate the buyer side of a dual account). */
  buyer_ready?: boolean;
  credits_cents: number;
  notify_email: boolean;
  notify_sms: boolean;
  notify_push: boolean;
  /** Which sound matching-lead push alerts play. */
  alert_sound?: 'default' | 'emergency' | 'ping';
  /** Business location — anchors the distance shown in lead alerts.
   *  Set/cleared together (all three or all null) via profileApi.update. */
  base_address?: string | null;
  base_lat?: number | null;
  base_lng?: number | null;
};

export const profileApi = {
  get: ()                              => request<Profile>('/api/profile'),
  update: (data: Partial<Profile>)     => request<Profile>('/api/profile', { method: 'PATCH', body: JSON.stringify(data) }),
};

// ── Account (dual-role) ─────────────────────────────────────────────────────
export type CallingPhone = {
  id: string;
  phone: string;
  verified_at?: string | null;
};

function asCallingPhones(body: unknown): CallingPhone[] {
  const rows = Array.isArray(body)
    ? body
    : body && typeof body === 'object' && Array.isArray((body as { phones?: unknown }).phones)
      ? (body as { phones: unknown[] }).phones
      : [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== 'object') return [];
    const item = row as { id?: unknown; phone?: unknown; verified_at?: unknown };
    if (typeof item.id !== 'string' || typeof item.phone !== 'string') return [];
    return [{
      id: item.id,
      phone: item.phone,
      verified_at: typeof item.verified_at === 'string' ? item.verified_at : null,
    }];
  });
}

export const accountApi = {
  /** Add the missing side to a single-role account (makes it dual). After this
   *  the user signs out + back in and picks the new side at the gate. */
  enableRole: (role: 'buyer' | 'provider') =>
    request<{ ok: boolean; dualNow?: boolean; alreadyHad?: boolean }>(
      '/api/account/enable-role',
      { method: 'POST', body: JSON.stringify({ role }) },
    ),
  callingPhones: async () => asCallingPhones(await request<unknown>('/api/account/calling-phones')),
  sendCallingPhoneCode: (phone: string) =>
    request<{ ok?: boolean }>('/api/account/calling-phones', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  verifyCallingPhone: (phone: string, code: string) =>
    request<{ ok?: boolean }>('/api/account/calling-phones/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
    }),
  deleteCallingPhone: (id: string) =>
    request<{ ok?: boolean }>(`/api/account/calling-phones/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};

// ── Preferences ────────────────────────────────────────────────────────────
export type Preference = {
  id: string;
  service_category: string;
  area_ids: string[];
  state_codes: string[];       // whole-state selections (e.g. ['FL', 'MA']); no radius applies
  radius_miles: number;        // 1–35 miles radius around each selected city/area center
  max_price_cents: number | null;
  notify_email: boolean;
  notify_push: boolean;
  notify_sms?: boolean;
};

export const preferencesApi = {
  get:    ()                             => request<Preference[]>('/api/preferences'),
  save:   (data: Partial<Preference>)    => request<Preference>('/api/preferences', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<Preference>) =>
    request<{ ok: boolean }>(`/api/preferences/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: string)                   => request<{ success: boolean }>(`/api/preferences/${id}`, { method: 'DELETE' }),
};

// ── Announcements (admin broadcasts inbox) ─────────────────────────────────
export type Announcement = {
  recipient_id: string;
  broadcast_id: string;
  title: string;
  body: string;
  accent_color: string | null;
  image_url: string | null;
  cta_label: string | null;
  cta_href: string | null;
  promo_credit_cents: number | null;
  promo_expired?: boolean;
  read: boolean;
  promo_claimed: boolean;
  created_at: string;
};

export const sessionApi = {
  /** Throttled last-active + login-IP beat (server dedups). Fire-and-forget. */
  ping: () => request<{ ok: boolean }>('/api/session/ping', { method: 'POST' }),
};

export const broadcastsApi = {
  inbox:      () => request<{ items: Announcement[]; unread: number }>(`/api/broadcasts?_t=${Date.now()}`),
  markRead:   (broadcastId: string) => request<{ ok: boolean }>(`/api/broadcasts/${broadcastId}`, { method: 'PATCH', body: JSON.stringify({ read: true }) }),
  markClick:  (broadcastId: string) => request<{ ok: boolean }>(`/api/broadcasts/${broadcastId}`, { method: 'PATCH', body: JSON.stringify({ clicked: true }) }),
  claim:      (broadcastId: string) => request<{ ok: boolean; already?: boolean; credited_cents?: number; error?: string }>(`/api/broadcasts/${broadcastId}/claim`, { method: 'POST' }),
};

// ── Service Categories ─────────────────────────────────────────────────────
export type ServiceCategory = {
  id: string;
  name: string;
  group_name: string | null;
  /** 30-day lead count when the categories API includes it. */
  lead_volume_30d?: number | null;
};

export const categoriesApi = {
  getAll: () => request<ServiceCategory[]>('/api/categories'),
};

// ── Lead Field Config (for Submit Lead form) ──────────────────────────────
export type LeadExtraField = {
  key:          string;
  label:        string;
  type:         'text' | 'select' | 'textarea' | 'date' | 'tel' | 'email';
  required:     boolean;
  options?:     string[];
  placeholder?: string;
  /** Render as searchable dropdown (type-to-filter, free text allowed). */
  searchable?:  boolean;
  /** Value MUST be one of options — free text rejected (client + server). */
  strict?:      boolean;
  /** Sibling field key whose value selects this field's options. */
  dependsOn?:   string;
  /** Options keyed by the dependsOn field's value (e.g. models per make). */
  optionsByParent?: Record<string, string[]>;
};

export type LeadFieldConfig = {
  needsAddress:            boolean;
  addressLabel:            string;
  addressOptionalJobTypes: string[];
  jobTypeLabel:            string;
  jobTypeOptions:          string[];
  categoryJobTypes:        Record<string, string[]>;
  autoPublish:             boolean;
  nationwideEligible:      boolean;
  // On-site categories: one location + radius, never nationwide/multi-area.
  locationLocked?:         boolean;
  serviceRadius?:          { min: number; max: number; default: number };
  extraFields:             LeadExtraField[];
  categoryExtraFields:     Record<string, LeadExtraField[]>;
  jobTypeFields:           Record<string, LeadExtraField[]>;
};

export const leadFieldsApi = {
  /** Fetch field config for a given category group + category name */
  getConfig: (group: string, category: string) =>
    request<LeadFieldConfig>(
      `/api/lead-fields?group=${encodeURIComponent(group)}&category=${encodeURIComponent(category)}`
    ),
};

// ── Places Autocomplete (city/area search) ─────────────────────────────────
export type PlacePrediction = {
  place_id:    string;
  description: string;  // "123 Oak Ave, Miami, Florida" or "Miami, Florida"
  city:        string;
  state:       string;
  lat:         number;
  lng:         number;
  street?:     string;  // Present for type=address results (e.g. "123 Oak Ave")
};

export const placesApi = {
  /** type="city" (default) → city/area search. type="address" → full street address search. */
  autocomplete: (input: string, type: 'city' | 'address' = 'city') =>
    request<PlacePrediction[]>(`/api/places/autocomplete?input=${encodeURIComponent(input)}&type=${type}`),
};

// ── Service Areas ──────────────────────────────────────────────────────────
export type ServiceArea = {
  id: string;
  name: string;
  city: string;
  state: string;
  lat: number | null;
  lng: number | null;
};

export const areasApi = {
  getAll: () => request<ServiceArea[]>('/api/areas'),

  /** Server-side type-ahead city/area search (never downloads the full catalog). */
  search: (q: string) =>
    request<ServiceArea[]>(`/api/areas/search?q=${encodeURIComponent(q)}`),

  /** Resolve specific areas by id (for chip/name display) without a full download.
   *  Returns [] immediately for an empty list so no needless request fires. */
  byIds: (ids: string[]) =>
    ids.length === 0
      ? Promise.resolve([] as ServiceArea[])
      : request<ServiceArea[]>(`/api/areas/search?ids=${encodeURIComponent(ids.join(','))}`),

  /** Create (or return existing) service area from a Places result.
   *  Used when a buyer searches for a city not in the pre-seeded list. */
  upsertFromPlace: (place: { name: string; city: string; state: string; lat: number; lng: number }) =>
    request<ServiceArea>('/api/areas', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(place),
    }),
};

// ── Phone verification ─────────────────────────────────────────────────────
export const phoneVerifyApi = {
  sendCode:   (phone: string) =>
    request<{ ok: boolean; phone: string }>('/api/profile/phone/send-code', {
      method: 'POST', body: JSON.stringify({ phone }),
    }),
  verifyCode: (code: string) =>
    request<{ ok: boolean; phone: string }>('/api/profile/phone/verify-code', {
      method: 'POST', body: JSON.stringify({ code }),
    }),
};

// ── Onboarding ─────────────────────────────────────────────────────────────
// Same endpoint the web /onboarding flow uses: saves profile fields, marks
// onboarding_complete=true, and upserts contractor_preferences.
export const onboardingApi = {
  complete: (body: {
    firstName:         string;
    lastName:          string;
    companyName?:      string;
    phone:             string;
    serviceCategories: string[];
    states:            string[];
    cities:            string[];
    areaNames:         string[];
    areaIds:           string[];  // preferred by the server — exact area rows
  }) =>
    request<{ ok: boolean; signupBonusCents?: number }>('/api/onboarding/complete', {
      method: 'POST', body: JSON.stringify(body),
    }),
};

// ── Signup pilot bonus (limited-time) ───────────────────────────────────────
export const promoApi = {
  signupBonus: () =>
    request<{ enabled: boolean; coverCents: number }>('/api/promo/signup-bonus'),
};

// ── Wallet deposits ────────────────────────────────────────────────────────
// Routes through /api/wallet/deposit (Cash App intro window) — same
// endpoint the Account screen uses. mobile:true → checkout redirects back
// into the app via leadco:// deep links.
export const walletApi = {
  depositCheckout: (amountCents: number) =>
    request<{ checkoutUrl: string }>('/api/wallet/deposit', {
      method: 'POST', body: JSON.stringify({ amountCents, mobile: true }),
    }),

  // NATIVE deposit — returns a PaymentIntent client secret for Stripe's
  // in-app PaymentSheet (card / Google Pay, Cash App app-to-app), no browser.
  // Server enforces the same Cash App
  // earned-trust caps as /deposit. Android sends 'googlepay' for card +
  // Google Pay (PaymentIntent payment_method_types ['card']).
  depositIntent: (amountCents: number, method: 'cashapp' | 'applepay' | 'googlepay') =>
    request<{ clientSecret: string; publishableKey: string | null; purchaseId: string }>(
      '/api/wallet/deposit-intent',
      { method: 'POST', body: JSON.stringify({ amountCents, method }) },
    ),
};

// ── Push token registration ────────────────────────────────────────────────
export const pushApi = {
  register: (token: string, platform: string) =>
    request<{ success: boolean }>('/api/push/register', {
      method: 'POST',
      body: JSON.stringify({ token, platform }),
    }),
  /** Called on sign-out so this device stops receiving the account's pushes. */
  unregister: (token: string) =>
    request<{ ok: boolean }>('/api/push/unregister', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
};

// ── Credits ────────────────────────────────────────────────────────────────
export const creditsApi = {
  buyCheckout: (amountCents: number) =>
    request<{ checkoutUrl: string; purchaseId: string }>('/api/credits/mobile-checkout', {
      method: 'POST',
      body: JSON.stringify({ amountCents }),
    }),
};

// ── Lead Signals ───────────────────────────────────────────────────────────
// Structured buyer→provider communication. No free text — buttons only.
// Buyer reports a call issue; provider responds with one of four fixed codes.

export interface LeadSignal {
  id:                string;
  purchase_id?:      string;  // present in signal row — used for deep-link navigation
  lead_id?:          string;  // present in signal row — used for deep-link navigation
  signal_type:       "no_answer" | "wrong_number";
  provider_response: "verifying" | "number_correct" | "customer_available" | "info_updated" | null;
  created_at:        string;
  responded_at:      string | null;
  /** true once the response window (admin-set, default 3 days) has closed —
   *  the thread is view-only; no new responses or notifications. */
  expired?:          boolean;
  /** Present in provider-side fetch (includes full lead + purchase details) */
  leads?:            {
    id: string;
    lead_code?: string | null;
    service_category: string;
    job_type: string;
    city: string;
    state: string;
    customer_name?: string | null;
    customer_phone?: string | null;
    customer_email?: string | null;
    public_summary?: string | null;
    price_cents?: number;
  };
  purchases?:        { id: string; purchased_at: string; amount_cents?: number };
}

export const signalsApi = {
  /** Buyer creates a signal — "no_answer" or "wrong_number" */
  create: (body: { purchase_id: string; signal_type: "no_answer" | "wrong_number" }) =>
    request<LeadSignal>("/api/lead-signals", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(body),
    }),

  /** Buyer checks signal status for a specific purchase */
  getForPurchase: (purchaseId: string) =>
    request<LeadSignal[]>(`/api/lead-signals?purchase_id=${encodeURIComponent(purchaseId)}`),

  /** Provider fetches all signals directed to them (with full lead details) */
  getProviderSignals: () =>
    request<LeadSignal[]>("/api/lead-signals"),

  /** Provider submits a structured response */
  respond: (
    signalId: string,
    response: "verifying" | "number_correct" | "customer_available" | "info_updated"
  ) =>
    request<{ ok: boolean; message: string }>(`/api/lead-signals/${signalId}/respond`, {
      method:  "PATCH",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ response }),
    }),
};

// ── Admin ──────────────────────────────────────────────────────────────────
export const adminApi = {
  getOverview: ()                      => request<Record<string, unknown>>('/api/admin/overview'),
  getLeads: (status?: string)          => request<Lead[]>(`/api/admin/leads${status ? `?status=${status}` : ''}`),
  reviewLead: (id: string, action: 'approve' | 'reject', reason?: string) =>
    request<{ success: boolean }>(`/api/admin/review/${id}`, {
      method: 'POST',
      body: JSON.stringify({ action, reason }),
    }),
  getUsers: ()                         => request<Profile[]>('/api/admin/users'),
};
