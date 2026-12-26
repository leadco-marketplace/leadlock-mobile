import type { PurchasedLead } from '@/lib/api';

/** Fields the My Leads search reads from a purchased-lead row. */
export type SearchablePurchasedLead = Pick<
  PurchasedLead,
  | 'lead_code'
  | 'zip_code'
  | 'city'
  | 'state'
  | 'service_category'
  | 'job_type'
  | 'purchased_at'
  | 'contact_phone'
  | 'contact_phone_alt'
  | 'phone_hidden'
  | 'contact_hidden'
  | 'is_old'
>;

export type MyLeadsDatePreset = 'any' | 'today' | '7d' | '30d' | 'custom';

export type MyLeadsDateFilter =
  | { kind: 'any' }
  | { kind: 'today' }
  | { kind: '7d' }
  | { kind: '30d' }
  | { kind: 'custom'; start: string; end: string };

/**
 * Nabbit bridge / pool numbers shown on the Call Customer card.
 * These are never the customer's phone and must not be searchable.
 */
export const NABBIT_POOL_PHONE_DIGITS = new Set(['4123658242']);

const MIN_PHONE_DIGITS = 3;

/** Lowercase and drop '#', spaces, and dashes so "#L5Q6W" matches "L5Q6W". */
export function normalizeLeadSearchText(value: string): string {
  return value.toLowerCase().replace(/[#\s\-–—]/g, '');
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function nationalDigits(value: string): string {
  const digits = digitsOnly(value);
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
  return digits;
}

export function isPoolOrMaskedPhone(phone: string | null | undefined): boolean {
  if (!phone) return false;
  if (/x/i.test(phone)) return true;
  const national = nationalDigits(phone);
  return NABBIT_POOL_PHONE_DIGITS.has(national) || NABBIT_POOL_PHONE_DIGITS.has(digitsOnly(phone));
}

/**
 * True only when this buyer can already see the real customer number.
 * Hidden, scrubbed, masked, and pool numbers are never treated as revealed.
 */
export function isCustomerPhoneRevealed(lead: SearchablePurchasedLead): boolean {
  if (lead.phone_hidden === true) return false;
  if (lead.is_old) return false;
  if (lead.phone_hidden === false) return true;
  // Older payloads may omit phone_hidden. Only search a present number when
  // contact details are not marked hidden.
  return !!lead.contact_phone && lead.contact_hidden !== true;
}

export function revealedCustomerPhones(lead: SearchablePurchasedLead): string[] {
  if (!isCustomerPhoneRevealed(lead)) return [];
  return [lead.contact_phone, lead.contact_phone_alt].filter((phone): phone is string => {
    if (!phone) return false;
    if (isPoolOrMaskedPhone(phone)) return false;
    return nationalDigits(phone).length >= MIN_PHONE_DIGITS;
  });
}

function textIncludes(haystack: string | null | undefined, needle: string): boolean {
  if (!haystack || !needle) return false;
  return normalizeLeadSearchText(haystack).includes(needle);
}

function phoneMatches(lead: SearchablePurchasedLead, queryDigits: string): boolean {
  if (queryDigits.length < MIN_PHONE_DIGITS) return false;
  for (const phone of revealedCustomerPhones(lead)) {
    const digits = digitsOnly(phone);
    const national = nationalDigits(phone);
    if (digits.includes(queryDigits) || national.includes(queryDigits)) return true;
  }
  return false;
}

/** Case-insensitive match across Job ID, ZIP, city/state, category, job type, and revealed phone. */
export function leadMatchesQuery(lead: SearchablePurchasedLead, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const needle = normalizeLeadSearchText(trimmed);
  if (needle) {
    if (textIncludes(lead.lead_code, needle)) return true;
    if (textIncludes(lead.zip_code, needle)) return true;
    if (textIncludes(lead.city, needle)) return true;
    if (textIncludes(lead.state, needle)) return true;
    const cityState = [lead.city, lead.state].filter(Boolean).join(' ');
    if (textIncludes(cityState, needle)) return true;
    if (textIncludes(lead.service_category, needle)) return true;
    if (textIncludes(lead.job_type, needle)) return true;
  }

  return phoneMatches(lead, digitsOnly(trimmed));
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function purchasedLocalDay(purchasedAt: string | null | undefined): Date | null {
  if (!purchasedAt) return null;
  const purchased = new Date(purchasedAt);
  if (Number.isNaN(purchased.getTime())) return null;
  return startOfLocalDay(purchased);
}

/** Date filter uses the purchase / unlock timestamp, in the device local calendar. */
export function leadMatchesDateFilter(
  purchasedAt: string | null | undefined,
  filter: MyLeadsDateFilter,
  now: Date = new Date(),
): boolean {
  if (filter.kind === 'any') return true;
  const purchasedDay = purchasedLocalDay(purchasedAt);
  if (!purchasedDay) return false;

  const today = startOfLocalDay(now);
  const purchasedTime = purchasedDay.getTime();
  const todayTime = today.getTime();

  if (filter.kind === 'today') return purchasedTime === todayTime;

  if (filter.kind === '7d' || filter.kind === '30d') {
    const daysBack = filter.kind === '7d' ? 6 : 29;
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysBack);
    return purchasedTime >= start.getTime() && purchasedTime <= todayTime;
  }

  const start = parseLocalDateKey(filter.start);
  const end = parseLocalDateKey(filter.end);
  if (!start || !end) return true;
  const rangeStart = Math.min(start.getTime(), end.getTime());
  const rangeEnd = Math.max(start.getTime(), end.getTime());
  return purchasedTime >= rangeStart && purchasedTime <= rangeEnd;
}

export function isMyLeadsFilterActive(query: string, filter: MyLeadsDateFilter): boolean {
  return query.trim().length > 0 || filter.kind !== 'any';
}

export function filterPurchasedLeads<T extends SearchablePurchasedLead>(
  leads: T[],
  query: string,
  filter: MyLeadsDateFilter,
  now: Date = new Date(),
): T[] {
  return leads.filter((lead) => (
    leadMatchesQuery(lead, query) && leadMatchesDateFilter(lead.purchased_at, filter, now)
  ));
}

export function formatLeadResultCount(matched: number, total: number): string {
  return `${matched} of ${total} lead${total === 1 ? '' : 's'}`;
}
