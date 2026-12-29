/**
 * Fire-and-forget buyer funnel events. A missing endpoint (404) is ignored
 * so older backends stay quiet. Never throws into the UI.
 */
import { BASE, authHeaders } from '@/api/client';

export type LeadEngagementEvent =
  | 'alert_opened'
  | 'lead_viewed'
  | 'checkout_started'
  | 'payment_failed'
  | 'purchased';

export function trackLeadEngagement(
  leadId: string | null | undefined,
  event: LeadEngagementEvent,
  meta?: Record<string, unknown>,
): void {
  if (!leadId) return;
  void (async () => {
    try {
      const headers = await authHeaders();
      const res = await fetch(`${BASE}/api/lead-engagement`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ leadId, event, meta: meta ?? {} }),
      });
      if (res.status === 404 || res.status === 405) return;
    } catch {
      /* fire-and-forget */
    }
  })();
}
