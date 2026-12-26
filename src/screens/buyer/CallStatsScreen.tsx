import React, { useCallback, useState } from 'react';
import { View, Text } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { SkeletonList } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { buyerApi, type CallStats } from '@/api/buyer';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

export function CallStatsScreen() {
  useTheme();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<CallStats | null>(null);

  const load = useCallback(async () => {
    try { setStats(await buyerApi.callStats()); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <ScreenShell title="Call stats" subtitle="How your purchased leads performed" onRefresh={load} refreshing={loading}>
      {loading || !stats ? <SkeletonList /> : stats.purchased === 0 ? (
        <EmptyState emoji="📞" title="No calls yet" body="Unlock a lead and call the customer. Call totals and recent attempts will show up here." />
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <Stat label="Calls" value={String(stats.purchased)} />
            <Stat label="Connected" value={`${Math.round(stats.connectRate * 100)}%`} />
            <Stat label="Missed" value={String(stats.noAnswer)} />
          </View>
          {stats.leads.map((l) => (
            <View key={l.id} style={{ backgroundColor: Colors.panel, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border2, padding: Spacing.md }}>
              <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{l.category}</Text>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 4 }}>
                {[l.city, l.outcome ?? 'No call yet'].filter(Boolean).join(' · ')}
              </Text>
            </View>
          ))}
        </>
      )}
    </ScreenShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: Colors.panel, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.borderOrange, padding: Spacing.sm }}>
      <Text style={{ color: Colors.muted, fontSize: FontSize.xs, fontWeight: '700' }}>{label.toUpperCase()}</Text>
      <Text style={{ color: Colors.foreground, fontSize: FontSize.md, fontWeight: '800' }}>{value}</Text>
    </View>
  );
}
