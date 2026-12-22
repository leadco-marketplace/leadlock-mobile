import React, { useCallback, useState } from 'react';
import { View, Text, Switch, Alert, TextInput } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonList } from '@/components/Skeleton';
import { buyerApi, type AutoBuyRule } from '@/api/buyer';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

export function AutoBuyScreen() {
  useTheme();
  const [loading, setLoading] = useState(true);
  const [rules, setRules] = useState<AutoBuyRule[]>([]);
  const [available, setAvailable] = useState(true);
  const [category, setCategory] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [list, avail] = await Promise.all([
      buyerApi.autoBuyRules(),
      buyerApi.availability(),
    ]);
    setRules(list ?? []);
    if (avail) setAvailable(avail.is_available);
    setNote(list ? null : 'Auto-buy is not available on this account yet. You can still unlock leads from the live feed.');
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function addRule() {
    if (!category.trim()) { Alert.alert('Enter a trade'); return; }
    try {
      const cents = maxPrice.trim() ? Math.round(parseFloat(maxPrice) * 100) : null;
      await buyerApi.createAutoBuyRule({ category: category.trim(), max_price_cents: cents });
      setCategory('');
      setMaxPrice('');
      await load();
    } catch (e: any) {
      Alert.alert('Could not save rule', e?.message ?? 'Please try again.');
    }
  }

  return (
    <ScreenShell title="Auto-buy" subtitle="Buy matching leads automatically" onRefresh={load} refreshing={loading}>
      {loading ? <SkeletonList /> : (
        <>
          {note ? <Text style={{ color: Colors.warn }}>{note}</Text> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: Colors.foreground, fontWeight: '700' }}>Available for auto-buy</Text>
            <Switch
              value={available}
              onValueChange={async (v) => {
                setAvailable(v);
                try { await buyerApi.setAvailability(v); } catch { setAvailable(!v); }
              }}
              accessibilityLabel="Available for auto-buy"
            />
          </View>
          {rules.length === 0 ? (
            <EmptyState emoji="⚡" title="No auto-buy rules" body="Add a trade and a max price. Matching leads can unlock from your wallet while you work." />
          ) : rules.map((r) => (
            <View key={r.id} style={{ backgroundColor: Colors.panel, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border2, padding: Spacing.md, gap: 6 }}>
              <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{r.category}</Text>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>
                {r.max_price_cents != null ? `Max $${(r.max_price_cents / 100).toFixed(0)}` : 'Any price'}
              </Text>
              <Button
                label={r.is_active ? 'Pause rule' : 'Activate rule'}
                variant="secondary"
                onPress={async () => { await buyerApi.toggleAutoBuyRule(r.id, !r.is_active); await load(); }}
              />
            </View>
          ))}
          <TextInput
            value={category}
            onChangeText={setCategory}
            placeholder="Trade, e.g. Locksmith"
            placeholderTextColor={Colors.placeholder}
            style={{ borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.md, padding: Spacing.md, color: Colors.foreground }}
          />
          <TextInput
            value={maxPrice}
            onChangeText={setMaxPrice}
            placeholder="Max price in dollars (optional)"
            placeholderTextColor={Colors.placeholder}
            keyboardType="decimal-pad"
            style={{ borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.md, padding: Spacing.md, color: Colors.foreground }}
          />
          <Button label="Add rule" onPress={addRule} fullWidth />
        </>
      )}
    </ScreenShell>
  );
}
