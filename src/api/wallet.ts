/**
 * Wallet API — names match docs/mobile-api.md on
 * leadco-marketplace `cursor/mobile-standalone-pay-aacd`.
 *
 *   GET  /api/wallet/summary
 *   GET  /api/wallet/deposit-offer
 *   POST /api/wallet/deposit-intent
 *   GET  /api/wallet/cashapp-status
 *   POST /api/wallet/refund
 *   POST /api/wallet/withdraw
 *   POST /api/wallet/repay-chargeback
 *   GET  /api/stripe/payment-methods
 *   POST /api/stripe/setup-intent
 *   DELETE /api/stripe/payment-methods/:pmId
 *   POST /api/connect/onboard
 *   GET  /api/connect/status
 *   GET  /api/provider/earnings
 */
import { request, requestOptional } from './client';
import { profileApi } from '@/lib/api';

export type DepositMethod = 'cashapp' | 'applepay' | 'googlepay';

export type CashAppStatus = {
  blocked?: boolean;
  gold?: boolean;
  allowed: boolean;
  perDepositCapCents: number;
  remainingCents?: number;
  owedCents: number;
  chargebackSuspended?: boolean;
  paymentMethods?: string[];
};

export type BonusOffer = {
  enabled: boolean;
  title: string;
  body?: string;
  bonusCents: number;
  minDepositCents?: number;
  percent?: number;
  capCents?: number | null;
  endsAt?: string | null;
};

export type WalletHistoryItem = {
  id: string;
  kind: string;
  label: string;
  amountCents: number;
  createdAt: string;
  status?: string;
};

export type FreeLeadCredits = {
  count: number;
  expiresAt: string | null;
};

export type WalletSummary = {
  balanceCents: number;
  bonusCents: number;
  refundableCents: number;
  earningsCents: number;
  heldEarningsCents: number;
  history: WalletHistoryItem[];
  bonusOffer: BonusOffer | null;
  savedCards: SavedCard[];
  connectStatus?: string | null;
  payoutsEnabled?: boolean;
  freeLeadCredits: FreeLeadCredits;
  paymentMethods?: string[];
};

export type SavedCard = {
  id: string;
  brand?: string;
  last4?: string;
  expMonth?: number;
  expYear?: number;
  isDefault?: boolean;
};

export type ProviderEarnings = {
  heldCents: number;
  availableCents: number;
  lifetimePaidCents: number;
  connectStatus: string | null;
  payoutsEnabled: boolean;
  payoutsSuspended: boolean;
  hasConnectAccount: boolean;
};

function asFreeLeadCredits(raw: any): FreeLeadCredits {
  const count = Number(raw?.count ?? 0);
  const expiresAt = typeof raw?.expiresAt === 'string' ? raw.expiresAt : null;
  if (!Number.isFinite(count) || count <= 0) return { count: 0, expiresAt: null };
  return { count, expiresAt };
}

function mapCard(raw: any): SavedCard {
  return {
    id: raw.id,
    brand: raw.brand ?? raw.card?.brand,
    last4: raw.last4 ?? raw.card?.last4,
    expMonth: raw.expMonth ?? raw.exp_month ?? raw.card?.exp_month,
    expYear: raw.expYear ?? raw.exp_year ?? raw.card?.exp_year,
    isDefault: !!(raw.isDefault ?? raw.is_default ?? raw.default),
  };
}

function asBonusOffer(raw: any): BonusOffer | null {
  if (!raw || raw.enabled === false) return null;
  const example = Array.isArray(raw.examples) ? raw.examples[0] : null;
  const bonusCents = Number(example?.bonus_cents ?? raw.bonusCents ?? 0);
  const percent = Number(raw.percent ?? raw.bonusPercent ?? raw.bonus_percent ?? 0);
  const endsAt = typeof raw.ends_at === 'string' ? raw.ends_at
    : typeof raw.endsAt === 'string' ? raw.endsAt
    : null;
  if (endsAt) {
    const endsMs = Date.parse(endsAt);
    if (!Number.isNaN(endsMs) && endsMs < Date.now()) return null;
  }
  if (!raw.enabled && bonusCents <= 0 && !(percent > 0)) return null;
  if (!example && bonusCents <= 0 && !(raw.tiers?.length) && !(percent > 0)) return null;
  return {
    enabled: raw.enabled !== false,
    title: 'Deposit and get a bonus',
    body: example?.label ?? raw.body,
    bonusCents: bonusCents || Number(raw.tiers?.[0]?.bonus_cents ?? 0),
    minDepositCents: example?.deposit_cents ?? raw.tiers?.[0]?.min_amount_cents,
    percent: percent > 0 ? percent : undefined,
    capCents: raw.capCents ?? raw.cap_cents ?? null,
    endsAt: typeof endsAt === 'string' ? endsAt : null,
  };
}

function historyFromSummary(remote: any): WalletHistoryItem[] {
  const items: WalletHistoryItem[] = [];
  for (const row of remote.ledger ?? []) {
    const credit = row.direction === 'credit';
    items.push({
      id: row.id,
      kind: row.reason ?? 'ledger',
      label: String(row.reason ?? 'Wallet activity').replace(/_/g, ' '),
      amountCents: credit ? Number(row.amount_cents ?? 0) : -Number(row.amount_cents ?? 0),
      createdAt: row.created_at,
    });
  }
  if (items.length) return items;
  for (const row of remote.deposits ?? []) {
    items.push({
      id: row.id,
      kind: 'deposit',
      label: 'Deposit',
      amountCents: Number(row.amount_cents ?? 0),
      createdAt: row.created_at,
      status: row.status,
    });
  }
  return items;
}

export const walletApi = {
  cashAppStatus: () => request<CashAppStatus>('/api/wallet/cashapp-status'),

  depositIntent: (amountCents: number, method: DepositMethod) =>
    request<{
      clientSecret: string;
      publishableKey: string | null;
      purchaseId: string;
      customerId?: string;
      customer_id?: string;
      ephemeralKey?: string;
      ephemeral_key?: string;
      customerEphemeralKeySecret?: string;
      customerSessionClientSecret?: string;
      customer_session_client_secret?: string;
    }>(
      '/api/wallet/deposit-intent',
      { method: 'POST', body: JSON.stringify({ amountCents, method }) },
    ),

  refund: () =>
    request<{ ok: boolean; refundedCents?: number }>('/api/wallet/refund', { method: 'POST', body: '{}' }),

  withdraw: (amountCents: number) =>
    request<{ ok: boolean; payoutId?: string; amountCents?: number }>('/api/wallet/withdraw', {
      method: 'POST',
      body: JSON.stringify({ amountCents }),
    }),

  repayChargeback: () =>
    request<{ clientSecret?: string; checkoutUrl?: string; publishableKey?: string | null; purchaseId?: string }>(
      '/api/wallet/repay-chargeback',
      { method: 'POST', body: JSON.stringify({ mobile: true, native: true }) },
    ),

  connectOnboard: () =>
    request<{ url: string }>('/api/connect/onboard', { method: 'POST', body: '{}' }),

  connectStatus: () => requestOptional<{ connectStatus?: string; payoutsEnabled?: boolean }>('/api/connect/status'),

  earnings: () => requestOptional<ProviderEarnings>('/api/provider/earnings'),

  paymentMethods: async () => {
    const res = await requestOptional<{ customerId: string; methods: any[] }>('/api/stripe/payment-methods');
    if (!res) return null;
    return { customerId: res.customerId, methods: (res.methods ?? []).map(mapCard) };
  },

  setupIntent: () =>
    requestOptional<{ clientSecret: string; customerId: string; ephemeralKey?: string; publishableKey?: string | null }>(
      '/api/stripe/setup-intent',
      { method: 'POST', body: '{}' },
    ),

  deletePaymentMethod: (pmId: string) =>
    request<{ ok?: boolean }>(`/api/stripe/payment-methods/${encodeURIComponent(pmId)}`, { method: 'DELETE' }),

  setDefaultPaymentMethod: (pmId: string) =>
    requestOptional<{ ok?: boolean }>(`/api/stripe/payment-methods/${encodeURIComponent(pmId)}/default`, {
      method: 'POST',
      body: '{}',
    }),

  async bonusOffer(): Promise<BonusOffer | null> {
    const dedicated = await requestOptional<any>('/api/wallet/deposit-offer');
    return asBonusOffer(dedicated);
  },

  async summary(): Promise<WalletSummary> {
    const remote = await requestOptional<any>('/api/wallet/summary');
    const earnings = await walletApi.earnings();
    if (remote && remote.balanceCents != null) {
      return {
        balanceCents: Number(remote.balanceCents ?? remote.spendableCents ?? 0),
        bonusCents: Number(remote.bonusBalanceCents ?? remote.bonusCents ?? 0),
        refundableCents: remote.refundableCents != null
          ? Number(remote.refundableCents)
          : Math.max(0, Number(remote.balanceCents ?? 0) - Number(remote.bonusBalanceCents ?? remote.bonusCents ?? 0)),
        earningsCents: Number(earnings?.availableCents ?? 0),
        heldEarningsCents: Number(earnings?.heldCents ?? 0),
        history: historyFromSummary(remote),
        bonusOffer: asBonusOffer(remote.depositBonus) ?? await walletApi.bonusOffer(),
        savedCards: (remote.savedCards ?? []).map(mapCard),
        connectStatus: earnings?.connectStatus ?? null,
        payoutsEnabled: earnings?.payoutsEnabled,
        freeLeadCredits: asFreeLeadCredits(remote.freeLeadCredits),
        paymentMethods: Array.isArray(remote.paymentMethods) ? remote.paymentMethods.map(String) : undefined,
      };
    }

    const profile = await profileApi.get().catch(() => null);
    return {
      balanceCents: profile?.credits_cents ?? 0,
      bonusCents: 0,
      refundableCents: profile?.credits_cents ?? 0,
      earningsCents: earnings?.availableCents ?? 0,
      heldEarningsCents: earnings?.heldCents ?? 0,
      history: [],
      bonusOffer: await walletApi.bonusOffer(),
      savedCards: [],
      connectStatus: earnings?.connectStatus ?? null,
      payoutsEnabled: earnings?.payoutsEnabled,
      freeLeadCredits: { count: 0, expiresAt: null },
    };
  },
};
