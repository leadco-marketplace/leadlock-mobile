import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { measureTourTarget, onOpenTour, requestBuySegment, tourSeenKey } from '@/lib/tour';
import { navigationRef } from '@/navigation/navigationRef';
import { preferencesApi } from '@/lib/api';
import { walletApi, type BonusOffer } from '@/api/wallet';

type Role = 'buyer' | 'provider';
type Spot = { x: number; y: number; width: number; height: number };
type Step = {
  title: string;
  body: string;
  target?: string;
  tabIndex?: number;
  navigate?: () => void;
};

const TAB_COUNT = 5;
const TAB_BAR = 66;

function nav(name: string, params?: object) {
  try {
    (navigationRef.current as any)?.navigate(name, params);
  } catch {
    /* navigation may not be ready */
  }
}

function payName() {
  if (Platform.OS === 'ios') return 'Apple Pay';
  if (Platform.OS === 'android') return 'Google Pay';
  return 'Apple Pay or Google Pay';
}

function bonusLine(offer: BonusOffer | null): string {
  if (!offer?.enabled) return '';
  const percent = offer.percent && offer.percent > 0 ? offer.percent : null;
  if (percent == null) return ' A deposit bonus is active right now.';
  const label = Number.isInteger(percent) ? String(percent) : percent.toFixed(1);
  return ` A ${label}% deposit bonus is active right now.`;
}

function buyerSteps(offer: BonusOffer | null): Step[] {
  return [
    {
      title: 'Welcome to Nabbit',
      body: 'This short tour follows the current app. Skip is on every step, and you can replay the tour later from Account.',
    },
    {
      title: 'Buy: My Matches, All Leads, My Leads',
      body: 'The Buy tab has three lists. My Matches shows leads that fit the trades and areas you save. All Leads shows every live lead. My Leads shows the leads you already bought. My Matches is only filtered to your work after a trade and an area are saved. Set those in Account, under Get new leads alerts.',
      target: 'buy-pills',
      tabIndex: 0,
      navigate: () => { requestBuySegment('matches'); nav('MainTabs', { screen: 'Buy' }); },
    },
    {
      title: 'Unlock a lead right away',
      body: `Tap a lead, then pay with ${payName()}, Cash App, or a card. You can also pay from your wallet balance when it covers the price. A deposit is not required.`,
      target: 'buy-pills',
      tabIndex: 0,
      navigate: () => { requestBuySegment('all'); nav('MainTabs', { screen: 'Buy' }); },
    },
    {
      title: 'Call the customer',
      body: 'Open a bought lead from My Leads. The CALL CUSTOMER card shows the number and Call Customer Now. Call from your registered phone to connect. If the card shows a call code, enter that code when you call from another number. If it shows an extension instead, enter the extension when asked.',
      tabIndex: 0,
      navigate: () => { requestBuySegment('mine'); nav('MainTabs', { screen: 'Buy' }); },
    },
    {
      title: 'Mark the job and report a problem',
      body: "On a bought lead, Mark job result lets you choose Closed the job or Didn't close, then Good Lead or Issue. Tap a selected choice again to undo it. Report a problem is the link under that card. A report does not refund the lead by itself.",
      tabIndex: 0,
      navigate: () => { requestBuySegment('mine'); nav('MainTabs', { screen: 'Buy' }); },
    },
    {
      title: 'Spent, earned, and call stats',
      body: 'My Leads shows Private ROI: total spent, average cost per lead with the lead count, total earned, and a spent vs earned chart. Call stats sits under that card and opens how your purchased leads performed.',
      target: 'myleads-results',
      tabIndex: 0,
      navigate: () => { requestBuySegment('mine'); nav('MainTabs', { screen: 'Buy' }); },
    },
    {
      title: 'Wallet',
      body: `Wallet shows your balance. Use Deposit to top up with ${payName()}, Cash App, or a card.${bonusLine(offer)}`,
      target: 'wallet-deposit',
      tabIndex: 2,
      navigate: () => nav('MainTabs', { screen: 'Wallet' }),
    },
    {
      title: 'Inbox',
      body: 'Inbox lists buyer messages about leads you submitted, grouped by lead. Open a row to read and reply. If you only buy leads, this tab stays empty until you also sell.',
      target: 'inbox-body',
      tabIndex: 3,
      navigate: () => nav('MainTabs', { screen: 'Inbox' }),
    },
    {
      title: 'Account',
      body: 'Account has Get new leads alerts, where you pick trades, areas, and push, SMS, or email. Replay Tutorial is on this same screen.',
      target: 'account-alerts',
      tabIndex: 4,
      navigate: () => nav('MainTabs', { screen: 'Account' }),
    },
    {
      title: 'You are ready',
      body: 'Browse live leads on Buy. If your trades and areas are not saved yet, set them first so My Matches can follow your work.',
      navigate: () => nav('MainTabs', { screen: 'Buy' }),
    },
  ];
}

const SELLER_STEPS: Step[] = [
  {
    title: 'Welcome to Nabbit',
    body: 'This short tour follows the current seller screens. Skip is on every step, and you can replay the tour later from Account.',
  },
  {
    title: 'Sell',
    body: 'The Sell tab is your seller home. It shows sales, then My Submissions, My Categories, Chat Submit, Text-to-Submit, API & Widget, and Announcements.',
    target: 'sell-hub',
    tabIndex: 1,
    navigate: () => nav('MainTabs', { screen: 'Sell' }),
  },
  {
    title: 'Submit a lead',
    body: 'Use Chat Submit to describe the job, or Text-to-Submit to send it by SMS. My Submissions lists the leads you already sent and what they earned.',
    target: 'sell-hub',
    tabIndex: 1,
    navigate: () => nav('MainTabs', { screen: 'Sell' }),
  },
  {
    title: 'Wallet and payouts',
    body: 'Wallet shows Seller earnings. Seller payouts opens payout setup and Withdraw to bank after Stripe payout setup.',
    tabIndex: 2,
    navigate: () => nav('MainTabs', { screen: 'Wallet' }),
  },
  {
    title: 'Inbox',
    body: 'Inbox lists buyer messages about leads you submitted, grouped by lead. Open a conversation to reply.',
    target: 'inbox-body',
    tabIndex: 3,
    navigate: () => nav('MainTabs', { screen: 'Inbox' }),
  },
  {
    title: 'Account',
    body: 'Account holds your profile and notification settings. Replay Tutorial is on this screen.',
    target: 'account-replay',
    tabIndex: 4,
    navigate: () => nav('MainTabs', { screen: 'Account' }),
  },
  {
    title: 'You are ready',
    body: 'Open Sell and submit your first lead. Replay this tour anytime from Account.',
    navigate: () => nav('MainTabs', { screen: 'Sell' }),
  },
];

export function WelcomeTour({ role }: { role: Role }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [offer, setOffer] = useState<BonusOffer | null>(null);
  const [alertsReady, setAlertsReady] = useState(true);
  const insets = useSafeAreaInsets();
  const steps = useMemo(() => (role === 'provider' ? SELLER_STEPS : buyerSteps(offer)), [role, offer]);

  const start = useCallback(() => {
    setI(0);
    setOpen(true);
    walletApi.bonusOffer().then(setOffer).catch(() => setOffer(null));
    preferencesApi.get().then((prefs) => {
      const ready = (prefs ?? []).some((p) => !!p.service_category && ((p.area_ids?.length ?? 0) > 0 || (p.state_codes?.length ?? 0) > 0));
      setAlertsReady(ready);
    }).catch(() => setAlertsReady(true));
  }, []);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(tourSeenKey(role))
      .then((seen) => { if (active && !seen) start(); })
      .catch(() => {});
    return () => { active = false; };
  }, [role, start]);

  useEffect(() => onOpenTour(start), [start]);

  useEffect(() => {
    if (!open) return;
    steps[i]?.navigate?.();
  }, [open, i, steps]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setSpot(null);
    const target = steps[i]?.target;
    if (!target) return;
    const timer = setTimeout(() => {
      measureTourTarget(target).then((rect) => {
        if (alive) setSpot(rect);
      }).catch(() => { if (alive) setSpot(null); });
    }, 280);
    return () => { alive = false; clearTimeout(timer); };
  }, [open, i, steps]);

  const finish = useCallback((goAlerts = false) => {
    AsyncStorage.setItem(tourSeenKey(role), '1').catch(() => {});
    setOpen(false);
    if (goAlerts) nav('AlertSettings');
  }, [role]);

  if (!open || !steps[i]) return null;
  const step = steps[i];
  const last = i === steps.length - 1;
  const { width: W, height: H } = Dimensions.get('window');
  const dim = 'rgba(2,6,23,0.74)';
  const barBand = TAB_BAR + insets.bottom;
  const tabW = W / TAB_COUNT;
  const tabIndex = step.tabIndex;
  const hole = spot ?? (tabIndex != null ? {
    x: tabW * tabIndex + 6,
    y: H - barBand + 2,
    width: tabW - 12,
    height: barBand - 4,
  } : null);

  const cardTop = hole
    ? (hole.y > H * 0.45 ? Math.max(insets.top + 12, hole.y - 250) : Math.min(H - 280, hole.y + hole.height + 12))
    : undefined;

  return (
    <View style={styles.root} pointerEvents="auto">
      {hole ? (
        <>
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.max(0, hole.y), backgroundColor: dim }} />
          <View style={{ position: 'absolute', top: hole.y + hole.height, left: 0, right: 0, bottom: 0, backgroundColor: dim }} />
          <View style={{ position: 'absolute', top: hole.y, left: 0, width: Math.max(0, hole.x), height: hole.height, backgroundColor: dim }} />
          <View style={{ position: 'absolute', top: hole.y, left: hole.x + hole.width, right: 0, height: hole.height, backgroundColor: dim }} />
          <View
            pointerEvents="none"
            style={[styles.ring, { top: hole.y - 3, left: hole.x - 3, width: hole.width + 6, height: hole.height + 6, borderColor: Colors.orange }]}
          />
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: dim }]} />
      )}

      <View style={[
        styles.card,
        hole ? { left: Spacing.md, right: Spacing.md, top: cardTop } : styles.cardCentered,
        { backgroundColor: Colors.panel, borderColor: Colors.orange },
      ]}>
        <View style={styles.headerRow}>
          <Text style={[styles.kicker, { color: Colors.orange }]}>Step {i + 1} of {steps.length}</Text>
          <TouchableOpacity onPress={() => finish(false)} accessibilityRole="button" accessibilityLabel="Skip tour">
            <Text style={[styles.skip, { color: Colors.muted }]}>Skip</Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.title, { color: Colors.foreground }]}>{step.title}</Text>
        <Text style={[styles.body, { color: Colors.muted }]}>{step.body}</Text>
        <View style={styles.dots}>
          {steps.map((_, idx) => (
            <View key={idx} style={[styles.dot, idx === i ? { width: 20, backgroundColor: Colors.orange } : { width: 6, backgroundColor: Colors.border }]} />
          ))}
        </View>
        <View style={styles.actions}>
          {i > 0 && (
            <TouchableOpacity onPress={() => setI(i - 1)} style={[styles.btn, styles.btnGhost, { borderColor: Colors.border }]}>
              <Text style={[styles.btnGhostText, { color: Colors.foreground }]}>Back</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => {
              if (!last) { setI(i + 1); return; }
              finish(role === 'buyer' && !alertsReady);
            }}
            style={[styles.btn, { backgroundColor: Colors.orange }]}
          >
            <Text style={styles.btnText}>
              {last ? (role === 'buyer' && !alertsReady ? 'Set trades and areas' : 'Get started') : 'Next'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 1000, elevation: 1000 },
  ring: { position: 'absolute', borderWidth: 2, borderRadius: 12 },
  card: { position: 'absolute', borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.lg },
  cardCentered: { left: Spacing.lg, right: Spacing.lg, top: '28%' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kicker: { fontSize: FontSize.xs, fontWeight: '800', letterSpacing: 1 },
  skip: { fontSize: FontSize.sm },
  title: { fontSize: FontSize.lg, fontWeight: '700', marginTop: 4 },
  body: { fontSize: FontSize.md, marginTop: Spacing.sm, lineHeight: 21 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: Spacing.md },
  dot: { height: 6, borderRadius: 3 },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  btn: { flex: 1, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '600', fontSize: FontSize.md },
  btnGhost: { borderWidth: 1, backgroundColor: 'transparent' },
  btnGhostText: { fontWeight: '600', fontSize: FontSize.md },
});
