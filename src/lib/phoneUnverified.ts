/**
 * Phone verification is mandatory at signup. These helpers only catch a
 * leftover `phone_unverified` API error so callers can send the user to
 * verification instead of a generic failure. A missing `phone_verified_at`
 * is never treated as a reason to interrupt a registered buyer.
 */

const PHONE_UNVERIFIED_CODES = new Set([
  'phone_unverified',
  'phone_not_verified',
  'no_buyer_phone',
]);

function codeOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function isPhoneUnverifiedError(err: unknown): boolean {
  if (typeof err === 'string') return PHONE_UNVERIFIED_CODES.has(err);
  if (!err || typeof err !== 'object') return false;
  const row = err as { code?: unknown; message?: unknown; body?: unknown; error?: unknown };
  if (PHONE_UNVERIFIED_CODES.has(codeOf(row.code))) return true;
  if (PHONE_UNVERIFIED_CODES.has(codeOf(row.message))) return true;
  if (PHONE_UNVERIFIED_CODES.has(codeOf(row.error))) return true;
  if (row.body && typeof row.body === 'object') {
    const body = row.body as { error?: unknown; code?: unknown };
    if (PHONE_UNVERIFIED_CODES.has(codeOf(body.error))) return true;
    if (PHONE_UNVERIFIED_CODES.has(codeOf(body.code))) return true;
  }
  return false;
}
