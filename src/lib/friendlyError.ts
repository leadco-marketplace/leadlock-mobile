/**
 * friendlyError — turns a raw API error code (what `request()` throws as
 * e.message, e.g. "unauthorized", "nothing_to_refund") into a short, calm,
 * human message so the UI never shows raw codes.
 */
export type FriendlyError = { title: string; hint?: string };

const CODE_MESSAGES: Record<string, string> = {
  nothing_to_refund: 'Your wallet has no refundable balance right now.',
  refund_failed: 'The refund could not be completed. Please try again.',
  reserve_failed: 'The refund could not be started. Please try again.',
  unauthorized: 'Please sign in again to continue.',
  forbidden: "This isn't available on your account.",
  not_purchased: "This isn't available on your account.",
  mismatch: "This isn't available on your account.",
  purchase_not_found: "This lead isn't available on your account.",
  insert_failed: 'Something went wrong. Please try again.',
  stripe_not_configured: 'Payments are not available right now. Please try again later.',
  invalid_code: 'That code is not correct. Check the text message and try again.',
  invalid_phone: 'Enter a valid phone number.',
  phone_unverified: 'Verify your phone number to continue.',
  phone_not_verified: 'Verify your phone number to continue.',
  no_buyer_phone: 'Verify your phone number to continue.',
  phone_taken: 'That phone number is already on an account.',
  phone_in_use: 'That phone number is already on an account.',
  too_many_requests: 'Too many attempts. Please wait a moment and try again.',
  rate_limited: 'Too many attempts. Please wait a moment and try again.',
  account_on_hold: 'Your account is on hold. Open the hold screen to repay or contact support.',
  dispute_hold: 'Your account is on hold. Open the hold screen to repay or contact support.',
  already_sold: 'This lead was just sold to another buyer. You were not charged.',
  revenue_requires_won: 'Earnings can only be saved when the job was closed.',
  invalid_revenue: 'Enter a valid amount.',
  already_reported: "You've already reported this lead. We're reviewing it.",
  report_window_closed: 'Reports are accepted for 30 days after purchase.',
  not_paid: 'Only a paid lead can be reported.',
  bad_reason: 'Choose a reason for the report.',
  bad_notes: 'Notes must be text.',
  notes_too_long: 'Notes can be up to 1000 characters.',
  bad_request: 'Could not send the report. Check the reason and try again.',
  create_failed: 'Could not send the report. Please try again.',
};

export function friendlyError(code?: string | null): FriendlyError {
  const c = (code ?? '').toLowerCase();

  if (c === 'nothing_to_refund') {
    return { title: 'Nothing to refund', hint: CODE_MESSAGES.nothing_to_refund };
  }
  if (c === 'unauthorized' || c.includes('401') || c.includes('token')) {
    return { title: 'Session expired', hint: 'Please sign in again to continue.' };
  }
  if (c === 'forbidden' || c === 'not_purchased' || c === 'mismatch' || c === 'purchase_not_found') {
    return { title: 'Not available', hint: "This isn't available on your account." };
  }
  if (c.includes('network') || c.includes('fetch') || c.includes('timeout') || c.includes('failed to')) {
    return { title: 'Connection issue', hint: 'Check your signal and try again.' };
  }
  if (CODE_MESSAGES[c]) {
    return { title: 'Something went wrong', hint: CODE_MESSAGES[c] };
  }
  return { title: 'Something went wrong', hint: 'Please try again in a moment.' };
}

/** True when a string looks like a raw API code rather than a sentence. */
export function looksLikeErrorCode(value?: string | null): boolean {
  if (!value) return false;
  return /^[a-z][a-z0-9_]*$/.test(value.trim());
}

/** Human text for any thrown error or raw code. Never returns a snake_case code. */
export function friendlyMessage(err: unknown, fallback = 'Please try again.'): string {
  const raw = typeof err === 'string'
    ? err
    : err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : '';
  const code = err && typeof err === 'object' && 'code' in err
    ? String((err as { code?: unknown }).code ?? '')
    : '';
  const key = (code || raw).trim();
  if (CODE_MESSAGES[key]) return CODE_MESSAGES[key];
  if (looksLikeErrorCode(raw) || looksLikeErrorCode(code)) {
    const mapped = friendlyError(key);
    return mapped.hint ?? mapped.title;
  }
  if (raw && !looksLikeErrorCode(raw)) return raw;
  return fallback;
}
