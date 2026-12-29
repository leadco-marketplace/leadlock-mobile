/**
 * Fire-and-forget client events for payment, top-up, refund, and call-prepare
 * failures or cancellations. Never includes card data. A missing endpoint
 * (404) is ignored so older backends stay quiet.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { BASE, authHeaders, ApiError } from '@/api/client';

export type ClientEventOutcome = 'failed' | 'canceled';

function safeCode(value: unknown): string {
  const raw = String(value ?? 'unknown').trim() || 'unknown';
  return raw.replace(/\d{12,19}/g, 'redacted').slice(0, 80);
}

export function errorCodeOf(err: unknown, fallback = 'unknown'): string {
  if (err instanceof ApiError && err.code) return safeCode(err.code);
  if (err && typeof err === 'object' && 'code' in err && (err as { code?: unknown }).code) {
    return safeCode((err as { code?: unknown }).code);
  }
  return safeCode(fallback);
}

export function reportClientEvent(input: {
  errorCode: string;
  step: string;
  screen: string;
  amountCents?: number | null;
  outcome?: ClientEventOutcome;
  leadId?: string | null;
}): void {
  void (async () => {
    try {
      const headers = await authHeaders();
      const code = safeCode(input.errorCode);
      const body: Record<string, unknown> = {
        // Server `/api/client-events` reads `code`. Keep `errorCode` too so
        // older collectors that already log that field stay intact.
        code,
        errorCode: code,
        step: input.step,
        screen: input.screen,
        platform: Platform.OS,
        appVersion: Constants.expoConfig?.version ?? Constants.nativeAppVersion ?? 'unknown',
        outcome: input.outcome ?? 'failed',
      };
      if (typeof input.amountCents === 'number' && Number.isFinite(input.amountCents)) {
        body.amountCents = Math.round(input.amountCents);
      }
      if (input.leadId) body.leadId = input.leadId;
      const res = await fetch(`${BASE}/api/client-events`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      if (res.status === 404 || res.status === 405) return;
    } catch {
      /* fire-and-forget */
    }
  })();
}

export function reportPaymentSheetError(
  error: { code?: string } | null | undefined,
  step: string,
  screen: string,
  amountCents?: number | null,
  leadId?: string | null,
): void {
  if (!error) return;
  const canceled = error.code === 'Canceled';
  reportClientEvent({
    errorCode: canceled ? 'Canceled' : (error.code || 'payment_sheet_failed'),
    step,
    screen,
    amountCents,
    outcome: canceled ? 'canceled' : 'failed',
    leadId,
  });
}
