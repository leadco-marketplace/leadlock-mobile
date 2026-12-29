import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, TouchableOpacity, LayoutAnimation, Platform, UIManager, AppState } from 'react-native';
import * as Location from 'expo-location';
import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { notificationEvents } from '@/lib/notificationEvents';
import { StackActions } from '@react-navigation/native';
import { supabase } from '@/lib/supabase';
import { leadsApi, paymentsApi, preferencesApi, Lead, Preference, BuyerLocation, FeedFallback } from '@/lib/api';
import { walletApi, type BonusOffer } from '@/api/wallet';
import { buyerPayMethods, paymentMethodsFrom } from '@/lib/payMethods';
import { leadPaymentsApi } from '@/api/payments';
import { ensureStripe, walletPaySheetOptions, platformPayParams, paymentSheetCustomer, verifyCashAppAfterSdkError, cashAppSdkErrorStillPending, STRIPE_UNAVAILABLE_MESSAGE } from '@/lib/stripePay';
import { useStripe } from '@stripe/stripe-react-native';
import * as Haptics from 'expo-haptics';
import { SkeletonList } from '@/components/Skeleton';
import { BuyNavPills, type BuySegment } from '@/components/BuyNavPills';
import { FreeLeadCard } from '@/components/FreeLeadCard';
import { LeadCard }      from '@/components/LeadCard';
import { UnlockModal }   from '@/components/UnlockModal';
import { ScreenShell }   from '@/components/ScreenShell';
import { Colors, FontSize, Spacing, Radius, Shadow } from '@/theme';
import { useTheme }      from '@/contexts/ThemeContext';
import { useAuth }       from '@/contexts/AuthContext';
import { nabbitAlert } from '@/components/NabbitModal';
import { friendlyMessage } from '@/lib/friendlyError';
import { errorCodeOf, reportClientEvent, reportPaymentSheetError } from '@/lib/clientEvents';
import { ALREADY_OWNED_MESSAGE, purchaseIdFrom, readAlreadyOwned } from '@/lib/alreadyOwned';
import { hideOwnedLeads, ownedLeadIds, ownedLeadsLoaded, purchaseIdForOwnedLead, refreshOwnedLeads, rememberOwnedLead } from '@/lib/ownedLeads';
import { buyerStatsEvents } from '@/lib/buyerStatsEvents';
import { ApiError } from '@/api/client';
import { routeIfPhoneUnverified } from '@/lib/openPhoneVerification';
import { trackLeadEngagement } from '@/lib/leadEngagement';

// LayoutAnimation is enabled by default on iOS; Android needs the experimental
// flag (guarded — it's a no-op on the new architecture where it's always on).
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function leadUnlockFailureMessage(st: { status?: string; failureReason?: string | null; failure_reason?: string | null; leadGone?: boolean }): string {
  const reason = String(st.failureReason ?? st.failure_reason ?? '');
  if (st.status === 'refunded' || st.leadGone || /refund|finalize_failed|already_sold/i.test(reason)) {
    return 'This lead could not be unlocked. Your payment was refunded.';
  }
  return 'Payment was not completed. You were not charged.';
}

// Route params this screen accepts (from push-notification tap or deep link)
type LiveFeedRouteParams = { highlightLeadId?: string };

/** Returns true if the lead matches ANY of the buyer's saved alert preferences. */
function matchesPreferences(lead: Lead, prefs: Preference[]): boolean {
  if (prefs.length === 0) return true; // no prefs set — show everything
  return prefs.some(pref => {
    if (pref.service_category.toLowerCase() !== (lead.service_category ?? '').toLowerCase()) return false;
    const codes = pref.state_codes ?? [];
    if (codes.length === 0) return true; // category match, no location filter
    return codes.some(s => s.toLowerCase() === (lead.state ?? '').toLowerCase());
  });
}

export function LiveFeedScreen({
  segment,
  onSegment,
}: {
  segment?: BuySegment;
  onSegment?: (segment: BuySegment) => void;
} = {}) {
  const { profile, refreshProfile, isGuest, signOut, exitGuestToSignup } = useAuth();
  const { initPaymentSheet, presentPaymentSheet, confirmPlatformPayPayment, confirmPayment, retrievePaymentIntent } = useStripe();
  const navigation  = useNavigation<any>();
  const route       = useRoute<RouteProp<{ LiveFeed: LiveFeedRouteParams }, 'LiveFeed'>>();

  useTheme(); // re-render stat cards on theme change

  const [leads,         setLeads]        = useState<Lead[]>([]);
  const [fallbackLeads, setFallbackLeads] = useState<Lead[]>([]);
  const [fallbackMeta,  setFallbackMeta] = useState<FeedFallback | null>(null);
  const [ownedIds,      setOwnedIds]     = useState<Set<string>>(new Set());
  const [loading,       setLoading]      = useState(true);
  const [refreshing,    setRefreshing]   = useState(false);
  const [unlocking,     setUnlocking]    = useState<string | null>(null);
  const [confirmingPurchase, setConfirmingPurchase] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payRetryNote, setPayRetryNote] = useState<string | null>(null);
  const [leadPayMethods, setLeadPayMethods] = useState(() => buyerPayMethods(undefined));
  const [cashAppOk, setCashAppOk] = useState(true);
  const pendingCashApp = useRef<{ lead: Lead; purchaseId: string; clientSecret: string } | null>(null);
  const finishingCashApp = useRef(false);
  const purchaseLock = useRef(false);
  const [error,         setError]        = useState<string | null>(null);
  const [buyerLocation, setBuyerLocation] = useState<BuyerLocation>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [modalLead,     setModalLead]    = useState<Lead | null>(null);
  const [showMyMatchesLocal, setShowMyMatchesLocal] = useState(true);
  const showMyMatches = segment ? segment === 'matches' : showMyMatchesLocal;
  const [preferences,   setPreferences]  = useState<Preference[]>([]);
  // Leads currently in the 4-second "just sold" hold: they keep their list
  // position (sorted as if still available) and render with the SOLD stamp.
  const [justSoldIds,   setJustSoldIds]  = useState<Set<string>>(new Set());
  const [bonusOffer,    setBonusOffer]   = useState<BonusOffer | null>(null);

  const flatListRef = useRef<FlatList<Lead>>(null);
  // Always holds the latest `load` so the realtime subscription isn't stale
  const loadRef = useRef(load);
  // Tracks whether we've already scrolled to a given notification lead so the
  // scroll doesn't repeat every time the 10-second feed poll refreshes `leads`.
  const highlightScrolledRef = useRef<string | null>(null);
  // Holds the active 5-minute clear timer so we can reset it on a new notification
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Always points to the latest applyHighlight so the event subscription
  // (set up once with [] deps) never captures a stale closure.
  const applyHighlightRef = useRef<(leadId: string) => void>(() => {});
  // ── "Just sold" hold plumbing ─────────────────────────────────────────────
  // Statuses from the PREVIOUS fetched snapshot — the first snapshot never
  // triggers a stamp (there's nothing to diff against).
  const prevStatusesRef  = useRef<Map<string, string>>(new Map());
  // One hold timer per lead id (multiple simultaneous sales each get their own)
  const holdTimersRef    = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  // Leads THIS user purchased — never stamp their own purchase.
  const selfPurchasedRef = useRef<Set<string>>(new Set());
  // Signature of the last rendered feed (id+status+price). Lets the fast poll
  // skip setLeads when nothing changed → no re-render on idle ticks.
  const feedSigRef       = useRef<string>('');

  // Put a lead into the 4s hold, then release with a smooth layout animation
  // so the re-sort (sold sinks to bottom) slides instead of jumping.
  const startSoldHold = useCallback((id: string) => {
    const existing = holdTimersRef.current.get(id);
    if (existing) clearTimeout(existing);
    setJustSoldIds(prev => { const next = new Set(prev); next.add(id); return next; });
    holdTimersRef.current.set(id, setTimeout(() => {
      holdTimersRef.current.delete(id);
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setJustSoldIds(prev => { const next = new Set(prev); next.delete(id); return next; });
    }, 4000));
  }, []);

  // Clear all hold timers on unmount — no setState after unmount / timer leaks
  useEffect(() => {
    const timers = holdTimersRef.current;
    return () => {
      timers.forEach(t => clearTimeout(t));
      timers.clear();
    };
  }, []);

  // ── Load buyer's alert preferences for "My Matches" filtering ───────────
  // Re-runs when the profile becomes available too. On a FRESH login the screen
  // can mount and fetch BEFORE the auth token/profile settle, so this came back
  // empty and hid the My Matches / All Leads toggle until an app restart. Adding
  // profile?.id makes it re-fetch the moment the session is ready → self-corrects.
  useEffect(() => {
    if (isGuest) return;
    preferencesApi.get().then(setPreferences).catch(() => {});
  }, [isGuest, profile?.id]);

  // Same first-login race for the feed itself — re-pull it once the profile is
  // ready so an empty first fetch doesn't leave the feed blank with no retry.
  useEffect(() => {
    if (!isGuest && profile?.id) loadRef.current?.(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, isGuest]);

  // ── Location permission ────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        setBuyerLocation({ lat: loc.coords.latitude, lng: loc.coords.longitude });
      } catch {
        // Location unavailable — feed works fine without it
      }
    })();
  }, []);

  async function load(silent = false, loc?: BuyerLocation) {
    if (!silent) setLoading(true);
    try {
      // Authenticated buyers ALWAYS get their categories scoped server-side
      // (matched=1) — the server reads their alert prefs from the DB, so this is
      // independent of client-side pref-loading state. That kills the stale-
      // closure race where a focus/realtime load captured empty prefs and
      // intermittently pulled every category (real estate, etc.). Guests browse all.
      if (!isGuest && (!silent || !ownedLeadsLoaded())) {
        const nextOwned = await refreshOwnedLeads();
        setOwnedIds(nextOwned);
      }
      const owned = isGuest ? new Set<string>() : ownedLeadIds();
      const feed = await leadsApi.getLiveFeed(loc ?? buyerLocation ?? undefined, {
        matched: !isGuest,
        includeFallback: !isGuest,
      });
      const data = hideOwnedLeads(feed.leads, owned);
      const nextFallback = hideOwnedLeads(feed.fallback?.leads ?? [], owned);
      // Signature of what actually matters visually (id + status + price). If it
      // is identical to the last render, SKIP setLeads entirely — this lets us
      // poll fast (every ~2s, for near-instant sold removal) WITHOUT re-rendering
      // the whole FlatList every tick when nothing changed (the flicker source).
      const sig = [
        data.map(l => `${l.id}:${l.status}:${l.price_cents}`).join('|'),
        nextFallback.map(l => `${l.id}:${l.status}:${l.price_cents}`).join('|'),
        [...owned].sort().join(','),
      ].join('::');
      if (sig === feedSigRef.current) { setError(null); return; }
      // Diff against the previous snapshot: any lead the viewer could see as
      // available/reserved that is now sold enters the "just sold" hold —
      // unless this user bought it themselves. First load never triggers.
      const prevStatuses = prevStatusesRef.current;
      if (prevStatuses.size > 0) {
        for (const l of data) {
          const was = prevStatuses.get(l.id);
          if (was && was !== 'sold' && l.status === 'sold' && !selfPurchasedRef.current.has(l.id)) {
            startSoldHold(l.id);
          }
        }
      }
      prevStatusesRef.current = new Map(data.map(l => [l.id, l.status]));
      feedSigRef.current = sig;
      setLeads(data);
      setFallbackLeads(nextFallback);
      setFallbackMeta(feed.fallback && nextFallback.length > 0 ? { ...feed.fallback, leads: nextFallback } : null);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  // Re-fetch when location becomes available
  useEffect(() => {
    load(false, buyerLocation ?? undefined);
  }, [buyerLocation]);

  // Keep applyHighlightRef current so the subscription (created once) always
  // calls the latest version — avoids stale-closure bugs with buyerLocation / load.
  applyHighlightRef.current = (leadId: string) => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    setHighlightedId(leadId);
    // NOTE: we no longer force "My Matches" off here. A notified lead now carries
    // the server `is_match` flag (same logic as the alert engine), so it appears
    // under My Matches on its own — flipping the toggle used to silently reset the
    // user's filter choice and leave it stuck on All Leads.
    highlightScrolledRef.current = null; // allow scroll to re-fire for this ID
    load(false, buyerLocation ?? undefined);
    highlightTimerRef.current = setTimeout(() => setHighlightedId(null), 5 * 60 * 1000);
  };

  // Refresh feed whenever the tab comes into focus (catches leads sold while away).
  // Also consumes any pending highlight stored before the screen mounted (cold-start).
  useFocusEffect(
    React.useCallback(() => {
      load(true, buyerLocation ?? undefined);
      if (!isGuest) {
        refreshOwnedLeads().then((ids) => setOwnedIds(ids)).catch(() => {});
      }
      // Refresh the wallet balance too — a deposit may have settled while the
      // user was on another tab / in the Stripe checkout. Without this the
      // balance chip only updated after an unrelated action.
      refreshProfile();
      walletApi.bonusOffer().then(setBonusOffer).catch(() => setBonusOffer(null));
      walletApi.summary().then((summary) => {
        if (summary.paymentMethods) setLeadPayMethods(buyerPayMethods(summary.paymentMethods));
      }).catch(() => {});
      // Pick up a highlight that was emitted before this screen got focus
      // (cold-start: emit fires before LiveFeedScreen subscribes).
      const pending = notificationEvents.consume();
      if (pending) applyHighlightRef.current(pending);
      return () => {
        // Drop leftover Apple Pay / card error text so it cannot float over
        // the feed after the sheet closes or the buyer leaves this screen.
        setPayRetryNote(null);
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [buyerLocation])
  );

  // Keep loadRef current so the realtime callback never captures a stale closure
  useEffect(() => { loadRef.current = load; });

  // Realtime lead feed updates — uses loadRef so it always calls the latest load.
  // The postgres_changes subscription requires the `leads` table to be in
  // Supabase's realtime publication and the buyer to have SELECT access.
  // If those conditions aren't met events are silently dropped, so we also
  // run a 30-second polling fallback to guarantee the feed stays current.
  useEffect(() => {
    // DEBOUNCE the realtime reload. postgres_changes fires for EVERY change to
    // ANY row in the leads table platform-wide — the hourly price-decay cron,
    // other buyers purchasing, status flips, etc. On a busy table that's many
    // events per second, and each one used to trigger a full re-fetch + re-render
    // of the whole (up to 1000-row) feed → the list flickered/stuttered even
    // while the user sat idle. Coalesce bursts: the first event schedules ONE
    // reload ~5s out; further events in that window are folded into it (the
    // reload picks up all accumulated changes). So no matter how much background
    // churn there is, the feed reloads at most once every ~5s.
    let pending: ReturnType<typeof setTimeout> | null = null;
    const scheduleReload = () => {
      if (pending) return;                    // a reload is already queued
      pending = setTimeout(() => { pending = null; loadRef.current(true); }, 5_000);
    };

    const channel = supabase
      .channel('leads-feed')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, scheduleReload)
      .subscribe();

    // Fast poll (~2 s) so a sold lead disappears near-instantly — the whole point
    // of Nabbit is grabbing a lead before it's gone. Realtime postgres_changes is
    // unreliable for the feed (RLS scopes buyers to their own rows, and the test
    // project's auth/DB clock drift can drop the realtime auth), so this poll is
    // the PRIMARY freshness path, not just a fallback. It's cheap: load() is now
    // diff-guarded (feedSigRef), so an unchanged poll does NOT re-render the list.
    // SCALE FOLLOW-UP: replace this per-client poll with a realtime BROADCAST of
    // just-sold lead ids (no RLS-per-row issue, no full re-fetch) at high volume.
    const poll = setInterval(() => loadRef.current(true), 2_000);

    return () => {
      if (pending) clearTimeout(pending);
      supabase.removeChannel(channel);
      clearInterval(poll);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Subscribe to notification events (runs once on mount) ────────────────
  // Fires applyHighlightRef.current whenever the user taps a push notification
  // and the screen is already mounted — avoids the React Navigation param
  // update problem where navigate() to an already-active tab is a silent no-op.
  useEffect(() => {
    return notificationEvents.subscribe((leadId) => {
      applyHighlightRef.current(leadId);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Sort: available/reserved first, recently sold sinks to bottom ─────────
  // Declared as useMemo (a hook) so it is always initialised before any early
  // return — this prevents the temporal-dead-zone ReferenceError that would
  // occur if the useEffect below ran while `loading` was true (which would have
  // caused the component to early-return before the old const declaration).
  // Leads in the "just sold" hold sort as if still available so the SOLD stamp
  // plays out in place — they sink to the bottom only when the hold releases.
  const sortedLeads = useMemo(
    () => [...leads].sort((a, b) => {
      const aSold = a.status === 'sold' && !justSoldIds.has(a.id) ? 1 : 0;
      const bSold = b.status === 'sold' && !justSoldIds.has(b.id) ? 1 : 0;
      return aSold - bSold;
    }),
    [leads, justSoldIds],
  );

  // ── "My Matches" filter: only show leads matching any saved alert pref ────
  const hasPreferences = preferences.length > 0;

  const primaryLeads = useMemo(() => {
    const visible = hideOwnedLeads(sortedLeads, ownedIds);
    if (!showMyMatches || !hasPreferences) return visible;
    // Use the server-computed is_match flag (same logic as the alert engine)
    // so anything that triggered an alert also appears under My Matches.
    // Fall back to the local category/state check only if the flag is absent
    // (older API responses).
    return visible.filter(l =>
      typeof l.is_match === 'boolean' ? l.is_match : matchesPreferences(l, preferences)
    );
  }, [sortedLeads, showMyMatches, preferences, hasPreferences, ownedIds]);

  const visibleFallbackLeads = useMemo(
    () => hideOwnedLeads(fallbackLeads, ownedIds),
    [fallbackLeads, ownedIds],
  );

  const showingFallback = primaryLeads.length === 0 && visibleFallbackLeads.length > 0;
  const displayLeads = showingFallback ? visibleFallbackLeads : primaryLeads;

  // Count how many leads match regardless of toggle state (for the badge)
  const matchCount = useMemo(
    () => hideOwnedLeads(sortedLeads, ownedIds).filter(l =>
      typeof l.is_match === 'boolean' ? l.is_match : matchesPreferences(l, preferences)).length,
    [sortedLeads, preferences, ownedIds],
  );

  // ── Scroll to highlighted lead once (does NOT reset the highlight) ────────
  // Re-runs whenever leads or highlightedId update (needed to find the index)
  // but scrolls only ONCE per notification ID via highlightScrolledRef — so the
  // 10-second feed poll never triggers a duplicate scroll.
  useEffect(() => {
    if (!highlightedId || displayLeads.length === 0 || loading) return;
    if (highlightScrolledRef.current === highlightedId) return; // already scrolled

    // Find the index in the RENDERED list (displayLeads), not the unfiltered
    // list, so scrollToIndex targets the correct row.
    const idx = displayLeads.findIndex((l) => l.id === highlightedId);
    if (idx < 0) {
      setError('The lead from your notification is no longer available in the feed.');
      const t = setTimeout(() => setError(null), 4000);
      return () => clearTimeout(t);
    }

    highlightScrolledRef.current = highlightedId; // mark done — don't scroll again

    const scrollTimer = setTimeout(() => {
      flatListRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.3 });
    }, 400);
    return () => clearTimeout(scrollTimer);
  }, [displayLeads, loading, highlightedId]);

  // ── Memoised renderItem ────────────────────────────────────────────────────
  // useCallback prevents a new function reference on every render, which would
  // bypass React.memo inside LeadCard and force all cards to re-render.
  const renderItem = useCallback(({ item }: { item: Lead }) => (
    <LeadCard
      lead={item}
      // Guests see the unlock button too — tapping it exits guest mode
      // straight to the Signup page (any action requires an account).
      onUnlock={
        profile?.role === 'admin' || item.status === 'sold'
          ? undefined
          : isGuest
            ? () => exitGuestToSignup()
            : () => handleUnlock(item)
      }
      unlocking={unlocking === item.id || confirmingPurchase || paying}
      highlighted={highlightedId === item.id}
      justSold={justSoldIds.has(item.id)}
    />
  // handleUnlock and highlightedId change rarely; unlocking changes per-unlock action
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [isGuest, profile?.role, unlocking, confirmingPurchase, paying, highlightedId, justSoldIds]);

  function removeLeadFromFeeds(leadId: string) {
    selfPurchasedRef.current.add(leadId);
    feedSigRef.current = '';
    setLeads(prev => prev.filter(l => l.id !== leadId));
    setFallbackLeads(prev => prev.filter(l => l.id !== leadId));
    setOwnedIds(prev => {
      const next = new Set(prev);
      next.add(leadId);
      return next;
    });
  }

  async function resolveOwnedPurchaseId(leadId: string, hinted?: string | null): Promise<string | null> {
    if (hinted) return hinted;
    const cached = purchaseIdForOwnedLead(leadId);
    if (cached) return cached;
    try {
      const rows = await leadsApi.getPurchased();
      const found = rows.find((row) => row.id === leadId);
      if (found?.purchase_id) {
        rememberOwnedLead(leadId, found.purchase_id);
        return found.purchase_id;
      }
    } catch { /* fall through */ }
    return null;
  }

  async function openOwnedLead(lead: Lead, purchaseId: string | null, alreadyOwned: boolean) {
    setModalLead(null);
    setPayRetryNote(null);
    if (purchaseId) rememberOwnedLead(lead.id, purchaseId);
    removeLeadFromFeeds(lead.id);
    buyerStatsEvents.emit();
    await refreshProfile();
    if (alreadyOwned) nabbitAlert(ALREADY_OWNED_MESSAGE);
    const resolved = purchaseId ?? await resolveOwnedPurchaseId(lead.id);
    if (resolved) {
      navigation.dispatch(StackActions.push('LeadDetail', {
        leadId: lead.id,
        purchaseId: resolved,
        justPurchased: !alreadyOwned,
      }));
      return;
    }
    nabbitAlert(alreadyOwned ? ALREADY_OWNED_MESSAGE : 'Lead unlocked', 'Open My Leads to view this purchase.');
  }

  async function handleAlreadyOwnedResponse(lead: Lead, source: unknown): Promise<boolean> {
    const owned = readAlreadyOwned(source);
    if (!owned) return false;
    await openOwnedLead(lead, owned.purchaseId || null, true);
    return true;
  }

  // ── Unlock handler ─────────────────────────────────────────────────────────
  function handleUnlock(lead: Lead) {
    if (purchaseLock.current || unlocking || confirmingPurchase || paying) return;
    const ownedPurchaseId = purchaseIdForOwnedLead(lead.id);
    if (ownedPurchaseId || ownedIds.has(lead.id)) {
      void openOwnedLead(lead, ownedPurchaseId ?? null, true);
      return;
    }
    setPayRetryNote(null);
    trackLeadEngagement(lead.id, 'checkout_started', { source: 'mobile_unlock_modal' });
    trackLeadEngagement(lead.id, 'lead_viewed', { source: 'mobile_unlock_modal' });
    setModalLead(lead);  // open the payment modal
  }

  function markSold(leadId: string) {
    prevStatusesRef.current.set(leadId, 'sold');
    setLeads(prev => prev.map(l =>
      l.id === leadId ? { ...l, status: 'sold', sold_at: new Date().toISOString() } : l
    ));
    setFallbackLeads(prev => prev.map(l =>
      l.id === leadId ? { ...l, status: 'sold', sold_at: new Date().toISOString() } : l
    ));
  }

  async function proceedUnlock(lead: Lead) {
    if (purchaseLock.current) return;
    purchaseLock.current = true;
    setUnlocking(lead.id);
    try {
      const result = await leadsApi.unlock(lead.id);
      if (await handleAlreadyOwnedResponse(lead, result)) return;
      const purchaseId = purchaseIdFrom(result);
      if (!purchaseId) {
        nabbitAlert('Could not unlock', 'Something went wrong. Please try again.');
        return;
      }
      rememberOwnedLead(lead.id, purchaseId);
      removeLeadFromFeeds(lead.id);
      buyerStatsEvents.emit();
      await refreshProfile();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      navigation.dispatch(StackActions.push('LeadDetail', { leadId: lead.id, purchaseId, justPurchased: true }));
    } catch (e: any) {
      if (await handleAlreadyOwnedResponse(lead, e instanceof ApiError ? e.body : e)) return;
      if (routeIfPhoneUnverified(e)) return;
      if (e.message === 'insufficient_credits') {
        setModalLead(lead);
      } else if (e.code === 'already_sold' || e.message === 'already_sold') {
        markSold(lead.id);
        nabbitAlert('Lead just sold', 'This lead was just sold to another buyer. You were not charged.');
        load(true);
      } else if (e.code === 'already_purchased' || e.message === 'already_purchased') {
        const purchaseId = await resolveOwnedPurchaseId(lead.id, purchaseIdFrom(e?.body));
        await openOwnedLead(lead, purchaseId, true);
      } else {
        nabbitAlert('Could not unlock', e.message ?? 'Something went wrong. Please try again.');
      }
    } finally {
      purchaseLock.current = false;
      setUnlocking(null);
    }
  }

  async function finishCashAppPurchase(lead: Lead, purchaseId: string) {
    if (finishingCashApp.current) return;
    finishingCashApp.current = true;
    setConfirmingPurchase(true);
    try {
      let paid = false;
      for (let i = 0; i < 16; i++) {
        try {
          const st = await leadPaymentsApi.pollCardIntent(lead.id, purchaseId);
          if (await handleAlreadyOwnedResponse(lead, st)) return;
          if (st.leadGone || st.status === 'refunded') {
            markSold(lead.id);
            nabbitAlert('Lead just sold', st.message ?? 'Another buyer purchased this lead a moment before you. Your payment was refunded.');
            load(true);
            return;
          }
          if (st.status === 'paid') { paid = true; break; }
          if (st.status === 'failed') {
            setConfirmingPurchase(false);
            setPayRetryNote('Payment was not completed. Try again or choose another method.');
            setModalLead(lead);
            return;
          }
        } catch { /* webhook may still be catching up */ }
        await new Promise((r) => setTimeout(r, 800));
      }
      rememberOwnedLead(lead.id, purchaseId);
      removeLeadFromFeeds(lead.id);
      buyerStatsEvents.emit();
      await refreshProfile();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (!paid) nabbitAlert('Payment received', 'We are unlocking your lead now.');
      navigation.dispatch(StackActions.push('LeadDetail', { leadId: lead.id, purchaseId, justPurchased: true }));
    } finally {
      pendingCashApp.current = null;
      finishingCashApp.current = false;
      setConfirmingPurchase(false);
    }
  }

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const pending = pendingCashApp.current;
      if (state !== 'active' || !pending || finishingCashApp.current) return;
      retrievePaymentIntent(pending.clientSecret).then(async ({ paymentIntent }) => {
        if (paymentIntent?.status === 'Succeeded' || paymentIntent?.status === 'Processing') {
          finishCashAppPurchase(pending.lead, pending.purchaseId).catch(() => {});
          return;
        }
        try {
          const st = await leadPaymentsApi.pollCardIntent(pending.lead.id, pending.purchaseId);
          if (st.status === 'paid') {
            finishCashAppPurchase(pending.lead, pending.purchaseId).catch(() => {});
            return;
          }
          if (st.status === 'failed' || st.status === 'refunded') {
            pendingCashApp.current = null;
            setConfirmingPurchase(false);
            setPayRetryNote('Payment was not completed. Try again or choose another method.');
            setModalLead(pending.lead);
            return;
          }
        } catch { /* webhook may still be catching up */ }
        // Still waiting on Cash App / Stripe. Keep the payment pending instead of
        // claiming failure — the buyer may already have approved the charge.
        if (paymentIntent?.status === 'RequiresAction' || paymentIntent?.status === 'RequiresConfirmation' || !paymentIntent?.status) {
          setPayRetryNote('Still confirming your Cash App payment. If you approved it, the lead will appear in My Leads shortly. Do not pay again.');
          setModalLead(pending.lead);
          return;
        }
        pendingCashApp.current = null;
        setConfirmingPurchase(false);
        setPayRetryNote('Payment was not completed. Try again or choose another method.');
        setModalLead(pending.lead);
      }).catch(() => {
        // A retrieve failure is not proof the charge failed. Keep polling.
        setPayRetryNote('Still confirming your Cash App payment. If you approved it, the lead will appear in My Leads shortly. Do not pay again.');
        setModalLead(pending.lead);
      });
    });
    return () => sub.remove();
  }, []);

  async function tryCardPurchase(lead: Lead, kind: 'wallet' | 'card' | 'cashapp' = 'card') {
    if (purchaseLock.current) return;
    purchaseLock.current = true;
    setPaying(true);
    setPayRetryNote(null);
    try {
      const intent = await paymentsApi.createCardIntent(lead.id, kind === 'cashapp' ? 'cashapp' : undefined);
      if (await handleAlreadyOwnedResponse(lead, intent)) return;
      if (!intent.clientSecret) {
        nabbitAlert('Payment error', 'Could not start payment.');
        return;
      }
      const offered = paymentMethodsFrom(intent);
      if (offered) setLeadPayMethods(buyerPayMethods(offered));
      if (kind === 'cashapp' && intent.method !== 'cashapp') {
        setCashAppOk(false);
        nabbitAlert('Cash App Pay unavailable', 'Cash App Pay is not available for lead checkout yet. Pay with Apple Pay, Google Pay, or a card.');
        return;
      }
      if (!(await ensureStripe(intent.publishableKey))) {
        nabbitAlert('Payment error', STRIPE_UNAVAILABLE_MESSAGE);
        return;
      }

      if (kind === 'cashapp') {
        pendingCashApp.current = { lead, purchaseId: intent.purchaseId, clientSecret: intent.clientSecret };
        setConfirmingPurchase(true);
        const { error: cashErr } = await confirmPayment(intent.clientSecret, { paymentMethodType: 'CashApp' });
        if (cashErr) {
          // The SDK error is not authoritative after the Cash App redirect.
          // Trust the PaymentIntent / our purchase record before telling the
          // buyer the payment failed (they may already have been charged).
          if (finishingCashApp.current) return;
          const verdict = await verifyCashAppAfterSdkError(retrievePaymentIntent, intent.clientSecret);
          if (finishingCashApp.current) return;
          let serverPaid = false;
          if (verdict !== 'succeeded' && verdict !== 'processing') {
            // Webhook may land a moment after the redirect; check our record.
            for (let i = 0; i < 4 && !serverPaid; i++) {
              try {
                const st = await leadPaymentsApi.pollCardIntent(lead.id, intent.purchaseId);
                if (st.status === 'paid') { serverPaid = true; break; }
                if (await handleAlreadyOwnedResponse(lead, st)) return;
                if (st.status === 'failed' || st.status === 'refunded') break;
              } catch { /* keep checking */ }
              await new Promise((res) => setTimeout(res, 800));
            }
          }
          if (serverPaid || verdict === 'succeeded' || verdict === 'processing') {
            await finishCashAppPurchase(lead, intent.purchaseId);
            return;
          }
          if (cashAppSdkErrorStillPending(verdict, cashErr)) {
            // Not settled either way. Do not claim failure: keep polling the
            // PaymentIntent and purchase record, and tell the buyer not to pay again.
            setPayRetryNote('Still confirming your Cash App payment. If you approved it, the lead will appear in My Leads shortly. Do not pay again.');
            setModalLead(lead);
            for (let i = 0; i < 16; i++) {
              if (finishingCashApp.current) return;
              try {
                const { paymentIntent } = await retrievePaymentIntent(intent.clientSecret);
                const piStatus = paymentIntent?.status;
                if (piStatus === 'Succeeded' || piStatus === 'Processing') {
                  await finishCashAppPurchase(lead, intent.purchaseId);
                  return;
                }
                const st = await leadPaymentsApi.pollCardIntent(lead.id, intent.purchaseId);
                if (st.status === 'paid') {
                  await finishCashAppPurchase(lead, intent.purchaseId);
                  return;
                }
                if (await handleAlreadyOwnedResponse(lead, st)) return;
                if (st.status === 'failed' || st.status === 'refunded' || piStatus === 'Canceled' || piStatus === 'RequiresPaymentMethod') {
                  break;
                }
              } catch { /* keep checking */ }
              await new Promise((res) => setTimeout(res, 1000));
            }
            if (finishingCashApp.current) return;
            try {
              const st = await leadPaymentsApi.pollCardIntent(lead.id, intent.purchaseId);
              if (st.status === 'paid' || await handleAlreadyOwnedResponse(lead, st)) {
                if (st.status === 'paid') await finishCashAppPurchase(lead, intent.purchaseId);
                return;
              }
              if (st.status === 'failed' || st.status === 'refunded') {
                pendingCashApp.current = null;
                setConfirmingPurchase(false);
                reportPaymentSheetError(cashErr, 'cashapp', 'LiveFeed', intent.amountCents, lead.id);
                setPayRetryNote('Cash App payment was not completed. Try again or choose another method.');
                setModalLead(lead);
                return;
              }
            } catch { /* still pending */ }
            setConfirmingPurchase(false);
            setPayRetryNote('Still confirming your Cash App payment. If you approved it, the lead will appear in My Leads shortly. Do not pay again.');
            setModalLead(lead);
            return;
          }
          pendingCashApp.current = null;
          setConfirmingPurchase(false);
          reportPaymentSheetError(cashErr, 'cashapp', 'LiveFeed', intent.amountCents, lead.id);
          setPayRetryNote('Cash App payment was not completed. Try again or choose another method.');
          setModalLead(lead);
          return;
        }
        await finishCashAppPurchase(lead, intent.purchaseId);
        return;
      }

      if (kind === 'wallet') {
        const { error: walletErr } = await confirmPlatformPayPayment(
          intent.clientSecret,
          platformPayParams(intent.amountCents, 'Nabbit Marketplace'),
        );
        if (walletErr) {
          reportPaymentSheetError(walletErr, 'platform_pay', 'LiveFeed', intent.amountCents, lead.id);
          setPayRetryNote(walletErr.code === 'Canceled'
            ? 'Payment canceled. Try again or choose another method.'
            : 'Payment not completed. Try again or choose another method.');
          setModalLead(lead);
          return;
        }
      } else {
      const { error: initErr } = await initPaymentSheet({
        ...walletPaySheetOptions('payment'),
        ...paymentSheetCustomer(intent),
        paymentIntentClientSecret: intent.clientSecret,
        applePay: undefined,
        googlePay: undefined,
        allowsDelayedPaymentMethods: false,
      });
      if (initErr) {
        reportPaymentSheetError(initErr, 'payment_sheet_init', 'LiveFeed', intent.amountCents, lead.id);
        nabbitAlert('Payment error', initErr.message ?? 'Could not start payment.');
        return;
      }

      const { error: payErr } = await presentPaymentSheet();
      if (payErr) {
        reportPaymentSheetError(payErr, 'card', 'LiveFeed', intent.amountCents, lead.id);
        setPayRetryNote(payErr.code === 'Canceled'
          ? 'Payment canceled. Try again or choose another method.'
          : 'Payment not completed. Try again or choose another method.');
        setModalLead(lead);
        return;
      }
      }

      selfPurchasedRef.current.add(lead.id);
      let paid = false;
      for (let i = 0; i < 8; i++) {
        try {
          const st = await leadPaymentsApi.pollCardIntent(lead.id, intent.purchaseId);
          if (await handleAlreadyOwnedResponse(lead, st)) return;
          if (st.leadGone || st.status === 'refunded') {
            markSold(lead.id);
            nabbitAlert('Lead just sold', st.message ?? 'Another buyer purchased this lead a moment before you. Your card was refunded.');
            load(true);
            return;
          }
          if (st.status === 'paid') { paid = true; break; }
          if (st.status === 'failed') {
            reportClientEvent({ errorCode: st.failureReason || 'payment_failed', step: 'payment', screen: 'LiveFeed', amountCents: intent.amountCents, leadId: lead.id });
            setPayRetryNote(`${leadUnlockFailureMessage(st)} Try again or choose another method.`);
            setModalLead(lead);
            return;
          }
        } catch { /* webhook may still be catching up */ }
        await new Promise((r) => setTimeout(r, 700));
      }
      rememberOwnedLead(lead.id, intent.purchaseId);
      removeLeadFromFeeds(lead.id);
      buyerStatsEvents.emit();
      await refreshProfile();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (!paid) {
        nabbitAlert('Payment received', 'We are unlocking your lead now.');
      }
      navigation.dispatch(StackActions.push('LeadDetail', { leadId: lead.id, purchaseId: intent.purchaseId, justPurchased: true }));
    } catch (ce: any) {
      if (await handleAlreadyOwnedResponse(lead, ce instanceof ApiError ? ce.body : ce)) return;
      if (routeIfPhoneUnverified(ce)) {
        setPayRetryNote(null);
        setModalLead(null);
        return;
      }
      if (ce.code === 'already_purchased' || ce.message === 'already_purchased') {
        const purchaseId = await resolveOwnedPurchaseId(lead.id, purchaseIdFrom(ce?.body));
        await openOwnedLead(lead, purchaseId, true);
      } else if (ce.code === 'already_sold' || ce.message === 'already_sold') {
        markSold(lead.id);
        nabbitAlert('Lead just sold', 'This lead was just sold to another buyer. You were not charged.');
        load(true);
      } else if (ce.message === 'card_intro_exhausted') {
        nabbitAlert(
          'Pay from your wallet',
          bonusOffer
            ? 'Card checkout is not available for this lead right now. Deposit and get a bonus, then unlock from your balance.'
            : 'Card checkout is not available for this lead right now. Add funds to your wallet, then unlock from your balance.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open wallet', onPress: () => navigation.navigate('Wallet') },
          ],
        );
      } else if (kind === 'cashapp' && /method|cashapp|unsupported|not_supported/i.test(String(ce?.code ?? ce?.message ?? ''))) {
        setCashAppOk(false);
        nabbitAlert('Cash App Pay unavailable', 'Cash App Pay is not available for lead checkout yet. Pay with Apple Pay, Google Pay, or a card.');
      } else if (ce.code === 'account_on_hold' || ce.code === 'dispute_hold' || ce.message === 'account_on_hold' || ce.message === 'dispute_hold') {
        return;
      } else {
        reportClientEvent({ errorCode: errorCodeOf(ce, 'payment_failed'), step: 'payment', screen: 'LiveFeed', amountCents: lead.buyer_price_cents ?? lead.price_cents, leadId: lead.id });
        setPayRetryNote('Payment was not completed. Try again or choose another method.');
        setModalLead(lead);
      }
    } finally {
      purchaseLock.current = false;
      setPaying(false);
      if (!pendingCashApp.current) setConfirmingPurchase(false);
    }
  }

  if (loading) {
    return (
      <ScreenShell scrollable={false}>
        <View style={{ padding: Spacing.md }}>
          <SkeletonList count={5} />
        </View>
      </ScreenShell>
    );
  }

  // ── Stats derived from current feed ───────────────────────────────────────
  const availableCount = leads.filter(l => l.status === 'available').length;
  const avgPrice = leads.length > 0
    ? leads.reduce((sum, l) => sum + (l.buyer_price_cents ?? Math.round(l.price_cents * 1.15)), 0) / leads.length
    : 0;
  const newestLead = leads.length > 0
    ? leads.reduce((a, b) =>
        new Date(a.published_at ?? a.created_at) > new Date(b.published_at ?? b.created_at) ? a : b
      )
    : null;

  return (
    <>
    <ScreenShell
      title="Live Feed"
      subtitle="New leads in real time"
      scrollable={false}
      rightElement={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          {profile && (
            <View style={styles.creditPill}>
              <Text style={styles.creditText}>
                💳 ${((profile.credits_cents ?? 0) / 100).toFixed(2)}
              </Text>
            </View>
          )}
          <View style={styles.liveDot}>
            <View style={styles.dot} />
            <Text style={styles.liveText}>LIVE</Text>
          </View>
        </View>
      }
    >
      {/* ── Stats bar ──────────────────────────────────────────────── */}
      {leads.length > 0 && (
        <View style={styles.statsRow}>
          <View style={[styles.statCard, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.55, shadowRadius: 18, elevation: 12 }]}>
            <Text style={styles.statLabel}>AVAILABLE</Text>
            <Text style={[styles.statValue, { color: Colors.foreground }]}>{availableCount}</Text>
            <Text style={[styles.statSub, { color: Colors.muted }]}>leads live</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.55, shadowRadius: 18, elevation: 12 }]}>
            <Text style={styles.statLabel}>AVG PRICE</Text>
            <Text style={[styles.statValue, { color: Colors.foreground }]}>${Math.round(avgPrice / 100)}</Text>
            <Text style={[styles.statSub, { color: Colors.muted }]}>in your areas</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.55, shadowRadius: 18, elevation: 12 }]}>
            <Text style={styles.statLabel}>NEWEST</Text>
            <Text numberOfLines={1} style={[styles.statValue, { fontSize: FontSize.sm, color: Colors.foreground }]}>
              {newestLead?.service_category ?? '—'}
            </Text>
            <Text style={styles.statSub}>just posted</Text>
          </View>
        </View>
      )}

      {segment && onSegment ? (
        <BuyNavPills segment={segment} onSegment={onSegment} matchCount={matchCount} />
      ) : null}

      <FreeLeadCard />

      {showingFallback ? (
        <View style={styles.errorBanner}>
          <Text style={{ color: Colors.foreground, fontWeight: '700' }}>
            {showMyMatches && hasPreferences
              ? 'No matches right now. Here are other leads you can unlock.'
              : 'Here are other leads you can unlock.'}
          </Text>
        </View>
      ) : null}

      {/* ── Guest banner ───────────────────────────────────────────── */}
      {isGuest && (
        <TouchableOpacity
          style={styles.guestBanner}
          onPress={() => { exitGuestToSignup(); }}
          activeOpacity={0.8}
        >
          <Text style={styles.guestBannerText}>
            👋 Browsing as guest — <Text style={{ fontWeight: '700', textDecorationLine: 'underline' }}>Sign up free to unlock leads</Text>
          </Text>
        </TouchableOpacity>
      )}

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {confirmingPurchase ? (
        <View style={styles.errorBanner}>
          <Text style={{ color: Colors.foreground, fontWeight: '700' }}>Confirming your purchase…</Text>
        </View>
      ) : null}

      <FlatList
        ref={flatListRef}
        style={{ flex: 1 }}
        data={displayLeads}
        keyExtractor={(l) => l.id}
        renderItem={renderItem}
        onRefresh={() => { setRefreshing(true); load(); }}
        refreshing={refreshing}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={displayLeads.length === 0 ? styles.emptyContainer : { paddingBottom: Spacing.xxl }}
        // ── Scroll performance ─────────────────────────────────────────────
        // removeClippedSubviews MUST stay false on iOS: when true it unmounts
        // off-screen rows and, after a re-layout (tab focus / KeyboardAvoidingView
        // / navigation transition), miscalculates clipping and blanks even the
        // VISIBLE rows — the "My Matches shows a count but the list is empty, and
        // it stops working after switching tabs" bug. windowSize + maxToRenderPerBatch
        // already bound the work, so we don't need this (HelpSupportScreen learned
        // the same lesson). Keep it false.
        removeClippedSubviews={false}
        // Render 8 cards per JS batch so the thread isn't locked painting all at once
        maxToRenderPerBatch={8}
        // Keep 5 "screens" of cards in memory (2 above + 2 below viewport + current)
        windowSize={5}
        // Only mount the first 10 cards synchronously on initial load
        initialNumToRender={10}
        // ── Scroll-to-index fallback ───────────────────────────────────────
        onScrollToIndexFailed={(info) => {
          flatListRef.current?.scrollToOffset({
            offset: info.averageItemLength * info.index,
            animated: true,
          });
        }}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyIcon}>{showMyMatches && hasPreferences ? '🎯' : '📭'}</Text>
            <Text style={styles.emptyTitle}>
              {showingFallback
                ? 'No other leads right now'
                : showMyMatches && hasPreferences ? 'No matches yet' : 'No live leads right now'}
            </Text>
            <Text style={styles.emptyDesc}>
              {showMyMatches && hasPreferences
                ? 'No leads match your alert preferences right now.\nTap "All Leads" to browse everything.'
                : 'Pull down to refresh, or check back soon.'}
            </Text>
          </View>
        }
      />

    </ScreenShell>

    {/* ── Unlock payment modal ──────────────────────────── */}
    <UnlockModal
      lead={modalLead}
      visible={modalLead !== null}
      walletCents={profile?.credits_cents ?? 0}
      bonusTitle={bonusOffer ? (bonusOffer.title || 'Deposit and get a bonus') : null}
      showCashApp={cashAppOk && leadPayMethods.includes('cashapp')}
      showWalletPay={leadPayMethods.includes(Platform.OS === 'ios' ? 'applepay' : 'googlepay')}
      showCardPay={leadPayMethods.includes('card')}
      retryNote={payRetryNote}
      onCancel={() => { setModalLead(null); setPayRetryNote(null); }}
      onConfirm={() => {
        if (purchaseLock.current || confirmingPurchase || paying) return;
        const lead = modalLead!;
        setModalLead(null);
        const ownedPurchaseId = purchaseIdForOwnedLead(lead.id);
        if (ownedPurchaseId || ownedIds.has(lead.id)) {
          void openOwnedLead(lead, ownedPurchaseId ?? null, true);
          return;
        }
        proceedUnlock(lead);
      }}
      onPayCard={(kind) => {
        if (purchaseLock.current || confirmingPurchase || paying) return;
        const lead = modalLead!;
        setModalLead(null);
        const ownedPurchaseId = purchaseIdForOwnedLead(lead.id);
        if (ownedPurchaseId || ownedIds.has(lead.id)) {
          void openOwnedLead(lead, ownedPurchaseId ?? null, true);
          return;
        }
        tryCardPurchase(lead, kind);
      }}
      onDepositBonus={() => {
        setModalLead(null);
        navigation.navigate('Wallet');
      }}
    />
    </>
  );
}

const styles = StyleSheet.create({
  centered:   { flex: 1, alignItems: 'center', justifyContent: 'center' },
  liveDot:    { flexDirection: 'row', alignItems: 'center', gap: 5 },

  // Stats bar
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  statCard: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: 2,
    padding: Spacing.sm + 2,
    gap: 2,
    alignItems: 'center',
  },
  statLabel: {
    fontSize: FontSize.xs - 2,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.orange,
    textTransform: 'uppercase',
  },
  statValue: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.foreground,
    fontVariant: ['tabular-nums'],
  },
  statSub: {
    fontSize: FontSize.xs - 2,
    color: Colors.muted,
  },
  dot: {
    width: 7, height: 7, borderRadius: 99,
    backgroundColor: Colors.accent2,
    shadowColor: Colors.accent2, shadowRadius: 4, shadowOpacity: 0.8, elevation: 3,
  },
  liveText:   { fontSize: FontSize.xs, fontWeight: '700', color: Colors.accent2, letterSpacing: 1 },
  creditPill: {
    backgroundColor: 'rgba(129,140,248,0.15)',
    borderRadius: Radius.xxl,
    borderWidth: 1,
    borderColor: 'rgba(129,140,248,0.35)',
    paddingVertical: 3,
    paddingHorizontal: Spacing.sm,
  },
  creditText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.accent,
    fontVariant: ['tabular-nums'],
  },
  errorBanner: {
    backgroundColor: 'rgba(248,113,113,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.30)',
    borderRadius: 10,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  errorText:    { fontSize: FontSize.sm, color: Colors.danger },
  emptyContainer: { flexGrow: 1, justifyContent: 'center' },
  emptyWrap:    { alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg },
  emptyIcon:    { fontSize: 48 },
  emptyTitle:   { fontSize: FontSize.md, fontWeight: '600', color: Colors.foreground },
  emptyDesc:    { fontSize: FontSize.sm, color: Colors.muted, textAlign: 'center' },

  // ── My Matches / All Leads toggle ──────────────────────────────────────
  // NOTE: color properties are intentionally absent — they're applied as
  // inline styles so they re-read Colors.* on every render (theme-aware).
  toggleBar: {
    flexDirection: 'row',
    borderRadius: Radius.xxl,
    borderWidth: 1,
    padding: 3,
    gap: 3,
    marginBottom: Spacing.sm,
  },
  toggleBtn: {
    flex: 1,
    borderRadius: Radius.xxl,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBtnText: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },

  // ── Guest banner ────────────────────────────────────────────────────────
  guestBanner: {
    backgroundColor: 'rgba(129,140,248,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(129,140,248,0.35)',
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    alignItems: 'center',
  },
  guestBannerText: {
    fontSize: FontSize.sm,
    color: Colors.accent,
    textAlign: 'center',
  },
});
