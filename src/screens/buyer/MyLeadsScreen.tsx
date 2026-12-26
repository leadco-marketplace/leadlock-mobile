import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet, ActivityIndicator,
  TouchableOpacity, RefreshControl, AppState,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { StackActions } from '@react-navigation/native';
import { leadsApi, PurchasedLead } from '@/lib/api';
import { ScreenShell } from '@/components/ScreenShell';
import { CreditPill } from '@/components/CreditPill';
import { Colors, FontSize, Spacing, Radius, Shadow } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { BuyNavPills, type BuySegment } from '@/components/BuyNavPills';
import { BuyerResultsDashboard } from '@/components/BuyerResultsDashboard';
import { TourTarget } from '@/components/TourTarget';
import { FreeLeadCard } from '@/components/FreeLeadCard';
import { outcomeLabel, readJobOutcomes, type JobOutcome } from '@/lib/jobOutcomes';
import { isFreeLeadPurchase } from '@/lib/freeLead';
import { buyerStatsEvents } from '@/lib/buyerStatsEvents';
import { MyLeadsSearchBar } from '@/components/MyLeadsSearchBar';
import {
  filterPurchasedLeads,
  isMyLeadsFilterActive,
  type MyLeadsDateFilter,
} from '@/lib/myLeadsSearch';

const SEARCH_DEBOUNCE_MS = 250;
function formatPrice(cents: number) { return `$${(cents / 100).toFixed(2)}`; }

function MyLeadsListHeader({
  segment,
  onSegment,
  showSearch,
  query,
  onQueryChange,
  onClearQuery,
  dateFilter,
  onDateFilterChange,
  matchedCount,
  totalCount,
  filterActive,
  error,
  onRetry,
  onOpenCallStats,
}: {
  segment?: BuySegment;
  onSegment?: (segment: BuySegment) => void;
  showSearch: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  onClearQuery: () => void;
  dateFilter: MyLeadsDateFilter;
  onDateFilterChange: (filter: MyLeadsDateFilter) => void;
  matchedCount: number;
  totalCount: number;
  filterActive: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenCallStats: () => void;
}) {
  return (
    <View>
      {segment && onSegment ? <BuyNavPills segment={segment} onSegment={onSegment} /> : null}
      <FreeLeadCard />
      <TourTarget id="myleads-results">
        <BuyerResultsDashboard />
        {showSearch ? (
          <MyLeadsSearchBar
            query={query}
            onQueryChange={onQueryChange}
            onClearQuery={onClearQuery}
            dateFilter={dateFilter}
            onDateFilterChange={onDateFilterChange}
            matchedCount={matchedCount}
            totalCount={totalCount}
            filterActive={filterActive}
          />
        ) : null}
        <TouchableOpacity
          onPress={onOpenCallStats}
          activeOpacity={0.8}
          delayPressIn={60}
          accessibilityRole="button"
          accessibilityLabel="Call stats"
          style={{
            backgroundColor: Colors.panel,
            borderColor: Colors.borderOrange,
            borderWidth: 2,
            borderRadius: Radius.lg,
            paddingHorizontal: Spacing.md,
            paddingVertical: Spacing.sm,
            marginBottom: Spacing.sm,
            ...Shadow.card,
            shadowColor: Colors.glowColor,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View>
            <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: FontSize.sm }}>Call stats</Text>
            <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 2 }}>How your purchased leads performed</Text>
          </View>
          <Text style={{ color: Colors.orange, fontWeight: '800' }}>›</Text>
        </TouchableOpacity>
      </TourTarget>
      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={onRetry} style={styles.errorRetry}>
            <Text style={styles.errorRetryText}>↻ Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

/** Amount the buyer actually paid, including the platform fee. */
function pricePaidCents(lead: PurchasedLead) {
  return lead.buyer_price_cents ?? Math.round(lead.price_cents * 1.15);
}



function PurchasedCard({ lead, outcome }: { lead: PurchasedLead; outcome: JobOutcome | null }) {
  const navigation = useNavigation<any>();
  useTheme(); // re-render on theme change so inline Colors.* picks up new values
  const badge = outcomeLabel(outcome);
  const badgeColor = outcome === 'won' ? Colors.good : outcome === 'lost' ? Colors.muted : Colors.warn;
  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}
      onPress={() => navigation.dispatch(StackActions.push('LeadDetail', { leadId: lead.id, purchaseId: lead.purchase_id }))}
      activeOpacity={0.85}
    >
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.category, { color: Colors.foreground }]}>{lead.service_category}</Text>
          <Text style={[styles.jobType, { color: Colors.textSecondary }]}>{lead.job_type}</Text>
          <Text style={[styles.location, { color: Colors.muted }]}>
            {lead.nationwide ? '🌐 Nationwide' : `${lead.city}, ${lead.state}`}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          {isFreeLeadPurchase(lead) ? (
            <Text style={[styles.price, { color: Colors.good }]}>Free lead</Text>
          ) : (
            <>
              <Text style={[styles.price, { color: Colors.foreground }]}>{formatPrice(pricePaidCents(lead))}</Text>
              <Text style={[styles.paidHint, { color: Colors.muted }]}>Paid, incl. fee</Text>
            </>
          )}
          <Text style={[styles.unlockedLabel, { color: Colors.accent }]}>✓ Unlocked</Text>
          <Text style={[styles.outcomeBadge, { color: badgeColor, borderColor: badgeColor }]}>{badge}</Text>
          {lead.report_status ? (
            <Text style={[styles.outcomeBadge, { color: Colors.muted, borderColor: Colors.border }]}>Reported</Text>
          ) : null}
          {lead.is_old && (
            <Text style={[styles.oldLeadBadge, { color: Colors.warn ?? '#b45309', borderColor: Colors.warn ?? '#b45309' }]}>Old Lead</Text>
          )}
          {lead.lead_code && (
            <Text style={[styles.leadCode, { color: Colors.orange }]}>#{lead.lead_code}</Text>
          )}
          <Text style={[styles.tapHint, { color: Colors.muted }]}>Tap to view →</Text>
        </View>
      </View>

      <Text style={[styles.purchasedAt, { color: Colors.muted }]}>
        Unlocked {new Date(lead.purchased_at).toLocaleDateString()}
      </Text>
      {!outcome ? (
        <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>Mark whether you closed this job.</Text>
      ) : null}
    </TouchableOpacity>
  );
}

export function MyLeadsScreen({
  segment,
  onSegment,
}: {
  segment?: BuySegment;
  onSegment?: (segment: BuySegment) => void;
} = {}) {
  useTheme(); // re-render on theme change
  const { refreshProfile } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const loadRef    = useRef<((silent?: boolean) => Promise<void>) | null>(null);
  // Anchor leads: every lead purchased in THIS session, kept visible even if a
  // full refresh returns a response that's momentarily missing some of them
  // (DB replica lag / caching). Keyed by purchase_id. Previously this held only
  // ONE lead, so buying a second lead could drop the first from the list.
  const anchors = useRef<Map<string, PurchasedLead>>(new Map());

  const [leads,      setLeads]      = useState<PurchasedLead[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error,      setError]      = useState<string | null>(null);
  const [outcomes,   setOutcomes]   = useState<Record<string, JobOutcome>>({});
  const [query,      setQuery]      = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<MyLeadsDateFilter>({ kind: 'any' });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const filteredLeads = useMemo(
    () => filterPurchasedLeads(leads, debouncedQuery, dateFilter),
    [leads, debouncedQuery, dateFilter],
  );
  const filterActive = isMyLeadsFilterActive(debouncedQuery, dateFilter);

  const clearSearch = useCallback(() => {
    setQuery('');
    setDebouncedQuery('');
    setDateFilter({ kind: 'any' });
  }, []);
  const clearQueryOnly = useCallback(() => {
    setQuery('');
    setDebouncedQuery('');
  }, []);
  const openCallStats = useCallback(() => {
    navigation.navigate('CallStats');
  }, [navigation]);

  // Stable load function — only uses state setters (always-stable references)
  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await leadsApi.getPurchased();
      // Union the server response with every lead purchased this session, keyed
      // by purchase_id, so an earlier purchase is NEVER dropped just because a
      // refresh momentarily didn't include it. Server rows win (freshest data);
      // session anchors fill any gaps.
      const byId = new Map<string, PurchasedLead>();
      for (const l of data) byId.set(l.purchase_id, l);
      for (const [pid, l] of anchors.current) {
        if (!byId.has(pid)) byId.set(pid, l);
      }
      const merged = Array.from(byId.values()).sort((a, b) => {
        const ta = new Date(a.purchased_at ?? 0).getTime();
        const tb = new Date(b.purchased_at ?? 0).getTime();
        return tb - ta; // newest first
      });
      setLeads(merged);
      const local = await readJobOutcomes(merged.map((l) => l.purchase_id));
      const next: Record<string, JobOutcome> = {};
      for (const lead of merged) {
        const localRow = local[lead.purchase_id];
        if (localRow?.cleared) continue;
        const server = lead.job_outcome === 'won' || lead.job_outcome === 'lost' ? lead.job_outcome : null;
        const saved = localRow?.outcome === 'won' || localRow?.outcome === 'lost' ? localRow.outcome : null;
        const value = server ?? saved;
        if (value) next[lead.purchase_id] = value;
      }
      setOutcomes(next);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load leads. Pull down to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []); // empty deps — state setters never change

  // Keep a ref so the AppState listener can always call the latest load()
  loadRef.current = load;

  // Reload on every tab focus + 2 s retry to handle any DB propagation lag
  // after a fresh purchase (the purchase row may not be visible on the read
  // replica yet by the time the first load fires).
  useFocusEffect(useCallback(() => {
    load(false);
    refreshProfile(); // keep the credit balance chip current
    const retry = setTimeout(() => loadRef.current?.(true), 2000);
    return () => clearTimeout(retry);
  }, [load]));

  useEffect(() => buyerStatsEvents.subscribe(() => {
    loadRef.current?.(true);
    refreshProfile();
  }), [refreshProfile]);

  // Reload when the app comes back to the foreground — covers the case where
  // the user went through a Stripe checkout in Safari and returned via deep link.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadRef.current?.(true);
    });
    return () => sub.remove();
  }, []);

  // LeadDetailScreen passes awaitPurchaseId after a fresh purchase.
  //
  // Root-cause note: the broad /api/my-leads URL (no params) can be served
  // from iOS NSURLSession's URL cache, returning the pre-unlock list even
  // though getPurchased() now appends ?_t=Date.now() to defeat it.
  //
  // As a belt-and-suspenders strategy: we FIRST use the specific-purchase
  // lookup (getPurchaseByPurchaseId) because it hits a unique URL with the
  // purchase UUID in the query string — a URL that was never cached before.
  // Once the specific lookup confirms the purchase is visible, we merge it
  // into the list immediately so the card appears without any delay, then
  // trigger a full background refresh to sync the complete sorted list.
  //
  // Poll every 500 ms, up to 20 tries (10 s), to handle DB replica lag.
  const awaitPurchaseId = route.params?.awaitPurchaseId;
  const awaitRef = useRef<string | null>(null);

  useEffect(() => {
    if (!awaitPurchaseId || awaitPurchaseId === awaitRef.current) return;
    awaitRef.current = awaitPurchaseId;
    let cancelled = false;
    let tries = 0;
    const MAX = 20; // 10 s total
    async function poll() {
      if (cancelled) return;
      try {
        // Use the specific-purchase URL — this hits a unique URL that iOS
        // has never cached, so it always returns the live server response.
        const results = await leadsApi.getPurchaseByPurchaseId(awaitPurchaseId);
        if (cancelled) return;
        const newLead = results.find((r) => r.purchase_id === awaitPurchaseId);
        if (newLead) {
          // Pin this lead so that even if a later full-refresh returns a stale
          // list (DB replica lag), it — and every other lead bought this
          // session — stays visible.
          anchors.current.set(newLead.purchase_id, newLead);
          // Immediately surface in the list
          setLeads((prev) => {
            const exists = prev.some((l) => l.purchase_id === awaitPurchaseId);
            if (exists) return prev;
            return [newLead, ...prev];
          });
          // Silently refresh — load() merges in the session anchors if needed
          loadRef.current?.(true);
          return;
        }
        if (tries < MAX) { tries++; setTimeout(poll, 500); }
      } catch { /* swallow — useFocusEffect retries on next focus */ }
    }
    poll();
    return () => { cancelled = true; };
  }, [awaitPurchaseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const retryLoad = useCallback(() => { load(false); }, [load]);
  const listHeader = useMemo(() => (
    <MyLeadsListHeader
      segment={segment}
      onSegment={onSegment}
      showSearch={leads.length > 0}
      query={query}
      onQueryChange={setQuery}
      onClearQuery={clearQueryOnly}
      dateFilter={dateFilter}
      onDateFilterChange={setDateFilter}
      matchedCount={filteredLeads.length}
      totalCount={leads.length}
      filterActive={filterActive}
      error={error}
      onRetry={retryLoad}
      onOpenCallStats={openCallStats}
    />
  ), [
    segment, onSegment, leads.length, query, clearQueryOnly, dateFilter,
    filteredLeads.length, filterActive, error, retryLoad, openCallStats,
  ]);

  if (loading) {
    return (
      <ScreenShell title="My Leads" scrollable={false}>
        {segment && onSegment ? <BuyNavPills segment={segment} onSegment={onSegment} /> : null}
        <FreeLeadCard />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={Colors.orange} size="large" />
        </View>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      title="My Leads"
      subtitle={`${leads.length} lead${leads.length !== 1 ? 's' : ''} unlocked`}
      rightElement={<CreditPill />}
      scrollable={false}
    >
      <FlatList
        style={{ flex: 1 }}
        data={filteredLeads}
        extraData={{ outcomes, filterActive }}
        keyExtractor={(l) => l.purchase_id}
        renderItem={({ item }) => <PurchasedCard lead={item} outcome={outcomes[item.purchase_id] ?? null} />}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        ListHeaderComponent={listHeader}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); load(true); }}
            tintColor={Colors.orange}
          />
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={
          filteredLeads.length === 0 ? { flexGrow: 1, paddingHorizontal: 4 } : { paddingBottom: Spacing.xxl, paddingHorizontal: 4 }
        }
        ListEmptyComponent={
          filterActive && leads.length > 0 ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingTop: 48, paddingHorizontal: Spacing.md }}>
              <Text style={{ fontSize: FontSize.md, fontWeight: '700', color: Colors.foreground, textAlign: 'center' }}>
                No leads match your search
              </Text>
              <TouchableOpacity
                onPress={clearSearch}
                style={styles.clearSearchBtn}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Text style={styles.clearSearchBtnText}>Clear search</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingTop: 80 }}>
              <Text style={{ fontSize: 48 }}>🔒</Text>
              <Text style={{ fontSize: FontSize.md, fontWeight: '600', color: Colors.foreground, textAlign: 'center' }}>
                No unlocked leads yet
              </Text>
              <Text style={{ fontSize: FontSize.sm, color: Colors.muted }}>
                Go to Live Feed to unlock your first lead.
              </Text>
            </View>
          )
        }
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.panel,
    borderRadius: Radius.xl,
    borderWidth: 2,
    // borderColor set inline on each card so it follows the active theme
    padding: Spacing.md,
    marginBottom: Spacing.sm + 4,
    gap: Spacing.sm,
    ...Shadow.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  category:     { fontSize: FontSize.base, fontWeight: '700', color: Colors.foreground },
  jobType:      { fontSize: FontSize.xs,   color: Colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
  location:     { fontSize: FontSize.xs,   color: Colors.muted },
  price:        { fontSize: FontSize.md,   fontWeight: '700', color: Colors.foreground, textAlign: 'right', fontVariant: ['tabular-nums'] },
  paidHint:     { fontSize: FontSize.xs - 2, color: Colors.muted, textAlign: 'right', marginTop: 1 },
  unlockedLabel:{ fontSize: FontSize.xs,   color: Colors.accent, textAlign: 'right', marginTop: 2 },
  outcomeBadge: { fontSize: FontSize.xs - 2, fontWeight: '800', textAlign: 'right', marginTop: 4, borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  leadCode:     { fontSize: FontSize.xs - 1, fontFamily: 'Courier', fontWeight: '700', textAlign: 'right', marginTop: 2, letterSpacing: 1 },
  oldLeadBadge: { fontSize: FontSize.xs - 2, fontWeight: '700', textAlign: 'right', marginTop: 2, borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' },
  tapHint:      { fontSize: FontSize.xs - 1, color: Colors.muted, textAlign: 'right', marginTop: 4 },
  notesBox: {
    backgroundColor: Colors.panel2,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  notesLabel:   { fontSize: FontSize.xs - 2, fontWeight: '700', letterSpacing: 1, color: Colors.muted, textTransform: 'uppercase' },
  notesText:    { fontSize: FontSize.xs, color: Colors.textSecondary, lineHeight: 18 },
  purchasedAt:  { fontSize: FontSize.xs, color: Colors.muted },
  clearSearchBtn: {
    marginTop: Spacing.sm,
    backgroundColor: Colors.accent,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  clearSearchBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: FontSize.sm,
  },

  errorBanner: {
    backgroundColor: 'rgba(248,113,113,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.30)',
    borderRadius: Radius.md,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  errorText: {
    flex: 1,
    fontSize: FontSize.xs,
    color: Colors.danger,
    lineHeight: 17,
  },
  errorRetry: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.danger,
  },
  errorRetryText: {
    fontSize: FontSize.xs,
    color: Colors.danger,
    fontWeight: '700',
  },
});
