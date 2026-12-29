/**
 * Pure parsers for purchased-lead push taps and purchases deep links.
 * Kept free of React Native imports so node tests can load this file.
 */

export type CallReminderTarget = {
  purchaseId?: string;
  leadId?: string;
  leadCode?: string;
};

const CALL_REMINDER_TITLES = new Set([
  'call your new lead',
  'call your free lead',
]);

const PURCHASES_DEEP_LINK =
  /^(leadco|leadcotest):\/\/purchases\/([A-Za-z0-9-]+)\/?(\?.*)?$/i;

function asId(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function firstId(...values: unknown[]): string | undefined {
  for (const value of values) {
    const id = asId(value);
    if (id) return id;
  }
  return undefined;
}

/** purchaseId from leadco://purchases/<id> or leadcotest://purchases/<id>. */
export function purchaseIdFromPurchasesDeepLink(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const match = url.trim().match(PURCHASES_DEEP_LINK);
  return match?.[2] ? asId(match[2]) : undefined;
}

export function isPurchasesDeepLink(url: string | null | undefined): boolean {
  return !!purchaseIdFromPurchasesDeepLink(url);
}

export function isCallReminderNotification(
  data: Record<string, unknown> | null | undefined,
  title?: string | null,
): boolean {
  const type = asId(data?.type)?.toLowerCase();
  if (type === 'call_reminder' || type === 'call_recording') return true;

  const url = typeof data?.url === 'string' ? data.url : '';
  if (purchaseIdFromPurchasesDeepLink(url)) return true;

  const screen = asId(data?.screen);
  const leadId = asId(data?.leadId);
  if (screen === 'LeadDetail' && leadId) return true;

  const normalizedTitle = (title ?? '').trim().toLowerCase();
  return CALL_REMINDER_TITLES.has(normalizedTitle);
}

export function parseCallReminderTarget(
  data: Record<string, unknown> | null | undefined,
): CallReminderTarget {
  const fromUrl = purchaseIdFromPurchasesDeepLink(
    typeof data?.url === 'string' ? data.url : undefined,
  );
  return {
    purchaseId: firstId(data?.purchaseId, fromUrl),
    leadId: firstId(data?.leadId),
    leadCode: firstId(data?.leadCode),
  };
}
