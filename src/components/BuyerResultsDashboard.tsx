import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Circle, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { buyerApi, type BuyerStats, type BuyerStatsRange } from '@/api/buyer';
import { Colors, FontSize, Radius, Shadow, Spacing } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { formatMoney } from '@/lib/money';
import { buyerStatsEvents } from '@/lib/buyerStatsEvents';

const RANGES: { id: BuyerStatsRange; label: string }[] = [
  { id: '30d', label: '30d' },
  { id: '90d', label: '90d' },
  { id: '12m', label: '12m' },
  { id: 'all', label: 'All' },
];

export function BuyerResultsDashboard() {
  useTheme();
  const [range, setRange] = useState<BuyerStatsRange>('30d');
  const [stats, setStats] = useState<BuyerStats | null>(null);
  const [hidden, setHidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    buyerApi.stats(range)
      .then((data) => {
        if (!alive) return;
        if (!data) {
          setHidden(true);
          setStats(null);
          return;
        }
        setHidden(false);
        setStats(normalizeStats(data));
      })
      .catch((e: any) => {
        if (!alive) return;
        setError(e?.message ?? 'Could not load your results.');
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [range]);

  useEffect(() => loadStats(), [loadStats]);
  useFocusEffect(useCallback(() => loadStats(), [loadStats]));
  useEffect(() => buyerStatsEvents.subscribe(() => { loadStats(); }), [loadStats]);

  if (hidden) return null;

  const marked = (stats?.wonCount ?? 0) + (stats?.lostCount ?? 0);
  const empty = !!stats && marked === 0;

  return (
    <View style={[styles.wrap, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.kicker, { color: Colors.muted }]}>MY RESULTS</Text>
          <Text style={[styles.title, { color: Colors.foreground }]}>Private ROI</Text>
        </View>
        <View style={[styles.ranges, { backgroundColor: Colors.panel2, borderColor: Colors.border }]}>
          {RANGES.map((r) => (
            <TouchableOpacity
              key={r.id}
              onPress={() => setRange(r.id)}
              style={[styles.rangeBtn, range === r.id && { backgroundColor: Colors.accent }]}
              activeOpacity={0.8}
              delayPressIn={60}
            >
              <Text style={{ color: range === r.id ? '#fff' : Colors.muted, fontWeight: '800', fontSize: 11 }}>{r.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {loading && !stats ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.accent} />
          <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>Loading your results…</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={{ color: Colors.danger, fontSize: FontSize.sm, textAlign: 'center' }}>{error}</Text>
        </View>
      ) : empty ? (
        <View style={styles.center}>
          <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: FontSize.base, textAlign: 'center' }}>
            Mark your jobs to see your results
          </Text>
          <Text style={{ color: Colors.muted, fontSize: FontSize.xs, textAlign: 'center', lineHeight: 17 }}>
            Open a bought lead and mark whether you closed the job. Earnings stay private.
          </Text>
        </View>
      ) : stats ? (
        <>
          <View style={styles.kpiRow}>
            <Kpi label="Total spent" cents={stats.spentCents} />
            <Kpi
              label="Avg cost per lead"
              cents={stats.leadsBought > 0 ? Math.round(stats.spentCents / stats.leadsBought) : null}
              subtitle={stats.leadsBought === 1 ? '1 lead' : `${stats.leadsBought} leads`}
            />
          </View>
          <View style={styles.kpiRow}>
            <Kpi label="Total earned" cents={stats.revenueCents} accent={Colors.good} />
            <Kpi label="Net profit" cents={stats.netCents} accent={stats.netCents >= 0 ? Colors.good : Colors.danger} />
          </View>
          <View style={styles.kpiRow}>
            <Kpi label="ROI" text={stats.roi == null ? '-' : formatRoi(stats.roi)} accent={stats.roi != null && stats.roi >= 0 ? Colors.good : Colors.danger} />
            <Kpi label="Close rate" text={formatRate(stats.closeRate)} />
          </View>
          <View style={styles.chartRow}>
            <View pointerEvents="none">
              <CloseRing rate={stats.closeRate} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.chartCaption, { color: Colors.muted }]}>Spent vs earned</Text>
              <View style={styles.legend}>
                <View style={[styles.swatch, { backgroundColor: '#3b82f6' }]} />
                <Text style={{ color: Colors.muted, fontSize: 10, fontWeight: '700' }}>Spent</Text>
                <View style={[styles.swatch, { backgroundColor: '#34d399' }]} />
                <Text style={{ color: Colors.muted, fontSize: 10, fontWeight: '700' }}>Earned</Text>
              </View>
              <SpendEarnChart series={stats.series} />
            </View>
          </View>
          {stats.unmarkedCount > 0 ? (
            <Text style={{ color: Colors.warn, fontSize: FontSize.xs }}>
              {stats.unmarkedCount} lead{stats.unmarkedCount === 1 ? '' : 's'} still not marked.
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function Kpi({
  label, cents, text, accent, subtitle,
}: {
  label: string;
  cents?: number | null;
  text?: string;
  accent?: string;
  subtitle?: string;
}) {
  return (
    <View style={[styles.kpi, { backgroundColor: Colors.panel2, borderColor: Colors.border }]}>
      <Text style={{ color: Colors.muted, fontSize: 11, fontWeight: '700' }}>{label}</Text>
      {cents == null && text == null ? (
        <Text style={{ color: accent ?? Colors.foreground, fontSize: 20, fontWeight: '800', marginTop: 4 }}>-</Text>
      ) : cents != null ? (
        <AnimatedMoney cents={cents} accent={accent} />
      ) : (
        <Text style={{ color: accent ?? Colors.foreground, fontSize: 20, fontWeight: '800', marginTop: 4, fontVariant: ['tabular-nums'] }}>
          {text}
        </Text>
      )}
      {subtitle ? (
        <Text style={{ color: Colors.muted, fontSize: 11, fontWeight: '600', marginTop: 2 }}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

function AnimatedMoney({ cents, accent }: { cents: number; accent?: string }) {
  const anim = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);

  useEffect(() => {
    anim.setValue(0);
    setShown(0);
    const id = anim.addListener(({ value }) => setShown(Math.round(cents * value)));
    Animated.timing(anim, { toValue: 1, duration: 800, useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [anim, cents]);

  return (
    <Text style={{ color: accent ?? Colors.foreground, fontSize: 20, fontWeight: '800', marginTop: 4, fontVariant: ['tabular-nums'] }}>
      {formatMoney(shown)}
    </Text>
  );
}

function CloseRing({ rate }: { rate: number }) {
  const pct = Math.max(0, Math.min(1, rate));
  const size = 92;
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const anim = useRef(new Animated.Value(0)).current;
  const [dash, setDash] = useState(c);

  useEffect(() => {
    anim.setValue(0);
    const id = anim.addListener(({ value }) => setDash(c * (1 - pct * value)));
    Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [anim, c, pct]);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={Colors.border} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={Colors.good}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={dash}
          strokeLinecap="round"
          rotation="-90"
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: 16 }}>{Math.round(pct * 100)}%</Text>
          <Text style={{ color: Colors.muted, fontSize: 9, fontWeight: '700' }}>CLOSE</Text>
        </View>
      </View>
    </View>
  );
}

function SpendEarnChart({ series }: { series: BuyerStats['series'] }) {
  const points = series?.length ? series : [];
  const max = Math.max(1, ...points.map((p) => Math.max(p.spentCents || 0, p.revenueCents || 0)));
  const grow = useRef(new Animated.Value(0)).current;
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    grow.setValue(0);
    setProgress(0);
    const id = grow.addListener(({ value }) => setProgress(value));
    Animated.timing(grow, { toValue: 1, duration: 650, useNativeDriver: false }).start();
    return () => grow.removeListener(id);
  }, [grow, points.length, max]);

  const width = 180;
  const height = 92;
  const bars = useMemo(() => points.slice(-8), [points]);

  if (!bars.length) {
    return <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>No activity in this range.</Text>;
  }

  const slot = width / bars.length;
  return (
    <View pointerEvents="none">
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} pointerEvents="none">
      <Defs>
        <LinearGradient id="spent" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#60a5fa" stopOpacity="1" />
          <Stop offset="1" stopColor="#3b82f6" stopOpacity="0.7" />
        </LinearGradient>
        <LinearGradient id="earned" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#6ee7b7" stopOpacity="1" />
          <Stop offset="1" stopColor="#34d399" stopOpacity="0.75" />
        </LinearGradient>
      </Defs>
      {bars.map((p, i) => {
        const spentH = ((p.spentCents || 0) / max) * (height - 8) * progress;
        const earnH = ((p.revenueCents || 0) / max) * (height - 8) * progress;
        const x = i * slot + 4;
        const barW = Math.max(4, slot / 2 - 5);
        return (
          <React.Fragment key={`${p.period}-${i}`}>
            <Rect x={x} y={height - spentH} width={barW} height={Math.max(spentH, 0)} rx={2} fill="url(#spent)" />
            <Rect x={x + barW + 2} y={height - earnH} width={barW} height={Math.max(earnH, 0)} rx={2} fill="url(#earned)" />
          </React.Fragment>
        );
      })}
    </Svg>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
      {bars.map((p, i) => (
        <Text key={`${p.period}-label-${i}`} style={{ color: Colors.muted, fontSize: 9, flex: 1, textAlign: 'center' }}>
          {formatPeriod(p.period)}
        </Text>
      ))}
    </View>
    </View>
  );
}

function formatPeriod(period: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    const d = new Date(`${period}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  }
  if (/^\d{4}-\d{2}$/.test(period)) {
    const d = new Date(`${period}-01T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { month: 'short' });
    }
  }
  return period;
}

function formatRoi(roi: number): string {
  const pct = Math.abs(roi) <= 10 ? roi * 100 : roi;
  return `${Math.round(pct)}%`;
}

function formatRate(rate: number): string {
  const pct = Math.max(0, Math.min(1, rate)) * 100;
  return `${Math.round(pct)}%`;
}

function normalizeStats(raw: BuyerStats): BuyerStats {
  return {
    leadsBought: Number(raw.leadsBought) || 0,
    spentCents: Number(raw.spentCents) || 0,
    wonCount: Number(raw.wonCount) || 0,
    lostCount: Number(raw.lostCount) || 0,
    unmarkedCount: Number(raw.unmarkedCount) || 0,
    closeRate: Number(raw.closeRate) || 0,
    revenueCents: Number(raw.revenueCents) || 0,
    netCents: Number(raw.netCents) || 0,
    roi: raw.roi == null ? null : Number(raw.roi),
    series: Array.isArray(raw.series) ? raw.series.map((p) => ({
      period: String(p.period ?? ''),
      spentCents: Number(p.spentCents) || 0,
      revenueCents: Number(p.revenueCents) || 0,
      bought: Number(p.bought) || 0,
      won: Number(p.won) || 0,
    })) : [],
  };
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: Radius.xl,
    borderWidth: 2,
    padding: Spacing.md,
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
    ...Shadow.card,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: FontSize.md, fontWeight: '800' },
  ranges: { flexDirection: 'row', borderWidth: 1, borderRadius: Radius.full ?? 999, padding: 2 },
  rangeBtn: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 999 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 18 },
  kpiRow: { flexDirection: 'row', gap: 8 },
  kpi: { flex: 1, borderWidth: 1, borderRadius: Radius.md, padding: 10 },
  chartRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  chartCaption: { fontSize: 11, fontWeight: '700', marginBottom: 4 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
});
