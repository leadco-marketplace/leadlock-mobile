import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';

export type CategorySale = { category: string; count: number; cents: number };

const SLICE_COLORS = ['#f97316', '#fbbf24', '#818cf8', '#34d399', '#f472b6', '#a78bfa'];
const OTHER = '#64748b';
const SEGMENTS = 48;

function money(cents: number) {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

function buildSlices(stats: CategorySale[]) {
  const top = stats.slice(0, 5);
  const rest = stats.slice(5);
  const slices = top.map((s, i) => ({ ...s, name: s.category, color: SLICE_COLORS[i] }));
  if (rest.length) {
    slices.push({
      category: 'Other',
      name: 'Other',
      count: rest.reduce((n, r) => n + r.count, 0),
      cents: rest.reduce((n, r) => n + r.cents, 0),
      color: OTHER,
    });
  }
  return slices;
}

export function categorySalesFromLeads(
  leads: { status: string; service_category: string; price_cents: number }[],
): CategorySale[] {
  const map = new Map<string, CategorySale>();
  for (const lead of leads) {
    if (lead.status !== 'sold') continue;
    const cur = map.get(lead.service_category) ?? { category: lead.service_category, count: 0, cents: 0 };
    cur.count += 1;
    cur.cents += lead.price_cents;
    map.set(lead.service_category, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.cents - a.cents);
}

export function SalesDonut({
  stats,
  totalCents,
  soldCount,
}: {
  stats: CategorySale[];
  totalCents: number;
  soldCount: number;
}) {
  useTheme();
  const slices = useMemo(() => buildSlices(stats), [stats]);
  const empty = totalCents <= 0 || slices.length === 0;

  const colors = useMemo(() => {
    if (empty) return Array.from({ length: SEGMENTS }, () => Colors.panel3);
    const out: string[] = [];
    for (const slice of slices) {
      const n = Math.max(1, Math.round((slice.cents / totalCents) * SEGMENTS));
      for (let i = 0; i < n && out.length < SEGMENTS; i++) out.push(slice.color);
    }
    while (out.length < SEGMENTS) out.push(slices[slices.length - 1].color);
    return out;
  }, [empty, slices, totalCents]);

  return (
    <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }]}>
      <Text style={[styles.kicker, { color: Colors.muted }]}>REVENUE BY CATEGORY</Text>
      <View style={styles.row}>
        <View style={styles.donutWrap} accessibilityLabel="Revenue share by category">
          {colors.map((color, i) => (
            <View
              key={i}
              style={[
                styles.tick,
                {
                  backgroundColor: color,
                  transform: [{ rotate: `${(360 / SEGMENTS) * i}deg` }, { translateY: -52 }],
                },
              ]}
            />
          ))}
          <View style={[styles.hole, { backgroundColor: Colors.panel }]}>
            {empty ? (
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs, fontWeight: '700', textAlign: 'center' }}>No sales yet</Text>
            ) : (
              <>
                <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: FontSize.sm }}>{money(totalCents)}</Text>
                <Text style={{ color: Colors.muted, fontSize: 10, fontWeight: '700' }}>{soldCount} SOLD</Text>
              </>
            )}
          </View>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          {empty ? (
            <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>Your first sold lead shows up here.</Text>
          ) : slices.map((s) => (
            <View key={s.name} style={styles.legendRow}>
              <View style={[styles.swatch, { backgroundColor: s.color }]} />
              <Text style={{ color: Colors.text, fontSize: FontSize.xs, flex: 1 }} numberOfLines={1}>{s.name}</Text>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>{Math.round((s.cents / totalCents) * 100)}%</Text>
              <Text style={{ color: Colors.foreground, fontSize: FontSize.xs, fontWeight: '700', minWidth: 52, textAlign: 'right' }}>{money(s.cents)}</Text>
            </View>
          ))}
        </View>
      </View>

      <Text style={[styles.kicker, { color: Colors.muted, marginTop: Spacing.md }]}>LEADS SOLD BY CATEGORY</Text>
      {stats.length === 0 ? (
        <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>No sales yet.</Text>
      ) : stats.slice(0, 6).map((s) => {
        const max = Math.max(1, ...stats.map((x) => x.count));
        return (
          <View key={s.category} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: Colors.text, fontSize: FontSize.xs, flex: 1 }} numberOfLines={1}>{s.category}</Text>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>{s.count} sold · {money(s.cents)}</Text>
            </View>
            <View style={[styles.barTrack, { backgroundColor: Colors.panel3 }]}>
              <View style={[styles.barFill, { width: `${Math.round((s.count / max) * 100)}%`, backgroundColor: Colors.orange }]} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.xl, padding: Spacing.md, gap: Spacing.sm },
  kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  donutWrap: { width: 120, height: 120, alignItems: 'center', justifyContent: 'center' },
  tick: { position: 'absolute', width: 10, height: 16, borderRadius: 3 },
  hole: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  barTrack: { height: 8, borderRadius: 99, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 99 },
});
