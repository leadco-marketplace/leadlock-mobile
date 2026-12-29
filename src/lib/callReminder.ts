/**
 * Call-reminder push taps open the purchased lead's detail screen
 * (phone + call button).
 *
 * Backend contract (web PR #25):
 *   {
 *     type: 'call_reminder',
 *     purchaseId: '<uuid>',
 *     leadId: '<uuid>',
 *     leadCode: '4IV12' | null,
 *     url: 'leadco://purchases/<purchaseId>',
 *     screen: 'LeadDetail',
 *   }
 *
 * Also accepted:
 *   - leadcotest://purchases/<purchaseId> on the test app
 *   - fallback: screen 'LeadDetail' + leadId (older staging pushes)
 *   - titles 'Call your new lead' / 'Call your free lead' with no ids
 *     → Buy > My Leads
 *   - type 'call_recording' (replay the customer call on the same lead)
 *
 * In-app destination: LeadDetail { leadId, purchaseId }.
 */
import { leadsApi, type PurchasedLead } from '@/lib/api';
import { navigationRef } from '@/navigation/navigationRef';
import { requestBuySegment } from '@/lib/tour';
import {
  parseCallReminderTarget,
  purchaseIdFromPurchasesDeepLink,
  type CallReminderTarget,
} from '@/lib/callReminderMatch';

export {
  isCallReminderNotification,
  isPurchasesDeepLink,
  parseCallReminderTarget,
  purchaseIdFromPurchasesDeepLink,
  type CallReminderTarget,
} from '@/lib/callReminderMatch';

let pending: CallReminderTarget | null = null;
let pendingMyLeads = false;
let flushInFlight = false;
let lastHandledKey: string | null = null;
let signedIn = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

export function queueCallReminder(target: CallReminderTarget, notificationKey?: string | null) {
  if (notificationKey && notificationKey === lastHandledKey && !pending) return;
  if (notificationKey) lastHandledKey = notificationKey;
  pending = target;
}

export function queueCallReminderFromUrl(url: string | null | undefined): boolean {
  const purchaseId = purchaseIdFromPurchasesDeepLink(url);
  if (!purchaseId) return false;
  queueCallReminder({ purchaseId }, url ?? undefined);
  return true;
}

/** BuyHomeScreen calls this on mount so a cold-start fallback still opens My Leads. */
export function consumePendingMyLeadsSegment(): boolean {
  const next = pendingMyLeads;
  pendingMyLeads = false;
  return next;
}

function requestMyLeadsList() {
  pendingMyLeads = true;
  requestBuySegment('mine');
}

function buyerStackReady(): boolean {
  const nav = navigationRef.current;
  if (!nav?.isReady()) return false;
  const names = nav.getRootState()?.routeNames;
  return Array.isArray(names) && names.includes('LeadDetail');
}

function openMyLeadsList() {
  const nav = navigationRef.current as { navigate: (name: string, params?: object) => void } | null;
  if (!nav) return;
  requestMyLeadsList();
  nav.navigate('MainTabs', { screen: 'Buy' });
}

function openLeadDetail(leadId: string, purchaseId?: string) {
  const nav = navigationRef.current as { navigate: (name: string, params?: object) => void } | null;
  if (!nav) return;
  requestMyLeadsList();
  nav.navigate('MainTabs', { screen: 'Buy' });
  setTimeout(() => {
    (navigationRef.current as { navigate: (name: string, params?: object) => void } | null)
      ?.navigate('LeadDetail', { leadId, purchaseId });
  }, 100);
}

function matchPurchase(
  rows: PurchasedLead[],
  target: CallReminderTarget,
): PurchasedLead | undefined {
  if (target.purchaseId) {
    const byPurchase = rows.find((row) => row.purchase_id === target.purchaseId);
    if (byPurchase) return byPurchase;
  }
  if (target.leadId) {
    const byLead = rows.find((row) => row.id === target.leadId);
    if (byLead) return byLead;
  }
  if (target.leadCode) {
    const code = target.leadCode.toLowerCase();
    const byCode = rows.find((row) => (row.lead_code ?? '').toLowerCase() === code);
    if (byCode) return byCode;
  }
  return undefined;
}

async function resolvePurchase(target: CallReminderTarget): Promise<PurchasedLead | null> {
  if (target.purchaseId) {
    try {
      const rows = await leadsApi.getPurchaseByPurchaseId(target.purchaseId);
      const found = matchPurchase(rows, target);
      if (found) return found;
    } catch {
      /* fall through to the full list */
    }
  }

  if (target.leadId || target.leadCode || target.purchaseId) {
    try {
      const rows = await leadsApi.getPurchased();
      const found = matchPurchase(rows, target);
      if (found) return found;
    } catch {
      /* LeadDetail can still load from leadId alone */
    }
  }

  return null;
}

/** PushResponseHandler keeps this in sync with the auth session. */
export function setCallReminderSignedIn(next: boolean) {
  signedIn = next;
  if (signedIn) void flushPendingCallReminder();
}

function scheduleFlushRetry() {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flushPendingCallReminder();
  }, 200);
}

/**
 * Open the queued reminder once the buyer is signed in and the lead stack
 * is on screen. Logged-out taps stay queued so login continues to the lead.
 */
export async function flushPendingCallReminder(): Promise<void> {
  if (!pending || flushInFlight) return;
  if (!signedIn) return;
  if (!buyerStackReady()) {
    scheduleFlushRetry();
    return;
  }

  const target = pending;
  flushInFlight = true;
  try {
    const hasIds = !!(target.purchaseId || target.leadId || target.leadCode);
    if (!hasIds) {
      pending = null;
      openMyLeadsList();
      return;
    }

    const found = await resolvePurchase(target);
    pending = null;

    if (found) {
      openLeadDetail(found.id, found.purchase_id);
      return;
    }

    if (target.leadId) {
      openLeadDetail(target.leadId, target.purchaseId);
      return;
    }

    openMyLeadsList();
  } finally {
    flushInFlight = false;
  }
}
