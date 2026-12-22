import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, Switch, Alert, TextInput, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonList } from '@/components/Skeleton';
import { buyerApi, type AutoBuyRule } from '@/api/buyer';
import { categoriesApi, areasApi, type ServiceCategory, type ServiceArea } from '@/lib/api';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius, Shadow } from '@/theme';

export function AutoBuyScreen() {
  useTheme();
  const [loading, setLoading] = useState(true);
  const [rules, setRules] = useState<AutoBuyRule[]>([]);
  const [available, setAvailable] = useState(true);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [category, setCategory] = useState<string | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [areaQuery, setAreaQuery] = useState('');
  const [areaResults, setAreaResults] = useState<ServiceArea[]>([]);
  const [area, setArea] = useState<ServiceArea | null>(null);
  const [maxPrice, setMaxPrice] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [list, avail, cats] = await Promise.all([
      buyerApi.autoBuyRules(),
      buyerApi.availability(),
      categoriesApi.getAll().catch(() => [] as ServiceCategory[]),
    ]);
    setRules(list ?? []);
    if (avail) setAvailable(avail.is_available);
    setCategories(cats);
    setNote(list ? null : 'Auto-buy is not available on this account yet. You can still unlock leads from the live feed.');
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const grouped = useMemo(() => categories, [categories]);

  async function searchAreas(q: string) {
    setAreaQuery(q);
    if (q.trim().length < 2) { setAreaResults([]); return; }
    try { setAreaResults(await areasApi.search(q.trim())); } catch { setAreaResults([]); }
  }

  async function addRule() {
    if (!category) { Alert.alert('Choose a trade', 'Pick a category from the list.'); return; }
    try {
      const cents = maxPrice.trim() ? Math.round(parseFloat(maxPrice) * 100) : null;
      await buyerApi.createAutoBuyRule({
        category,
        area_id: area?.id ?? null,
        max_price_cents: cents,
      });
      setCategory(null);
      setArea(null);
      setAreaQuery('');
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
          <View style={[card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: Colors.foreground, fontWeight: '800' }}>Available for auto-buy</Text>
              <Switch
                value={available}
                onValueChange={async (v) => {
                  setAvailable(v);
                  try { await buyerApi.setAvailability(v); } catch { setAvailable(!v); }
                }}
                trackColor={{ false: Colors.panel3, true: Colors.orange }}
                thumbColor={Colors.foreground}
                accessibilityLabel="Available for auto-buy"
              />
            </View>
          </View>
          {rules.length === 0 ? (
            <EmptyState emoji="⚡" title="No auto-buy rules" body="Pick a trade, an area, and a max price. Matching leads can unlock from your wallet while you work." />
          ) : rules.map((r) => (
            <View key={r.id} style={[card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
              <Text style={{ color: Colors.foreground, fontWeight: '800' }}>{r.category}</Text>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>
                {r.service_areas?.name ?? (r.area_id ? 'Selected area' : 'Any area')}
                {' · '}
                {r.max_price_cents != null ? `Max $${(r.max_price_cents / 100).toFixed(0)}` : 'Any price'}
              </Text>
              <Button
                label={r.is_active ? 'Pause rule' : 'Activate rule'}
                variant="secondary"
                onPress={async () => { await buyerApi.toggleAutoBuyRule(r.id, !r.is_active); await load(); }}
              />
            </View>
          ))}

          <TouchableOpacity
            onPress={() => setCatOpen((v) => !v)}
            style={[card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}
            accessibilityRole="button"
            accessibilityLabel="Choose trade"
          >
            <Text style={{ color: Colors.muted, fontSize: FontSize.xs, fontWeight: '700' }}>TRADE</Text>
            <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{category ?? 'Choose a category'}</Text>
          </TouchableOpacity>
          {catOpen && (
            <View style={[card, { backgroundColor: Colors.panel, borderColor: Colors.border2, maxHeight: 220 }]}>
              {grouped.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => { setCategory(c.name); setCatOpen(false); }}
                  style={{ paddingVertical: 8 }}
                >
                  <Text style={{ color: category === c.name ? Colors.orange : Colors.foreground }}>{c.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <View style={[card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
            <Text style={{ color: Colors.muted, fontSize: FontSize.xs, fontWeight: '700' }}>AREA</Text>
            {area ? (
              <TouchableOpacity onPress={() => setArea(null)}>
                <Text style={{ color: Colors.orange, fontWeight: '700' }}>{area.name}  ×</Text>
              </TouchableOpacity>
            ) : (
              <TextInput
                value={areaQuery}
                onChangeText={searchAreas}
                placeholder="Search a city or area"
                placeholderTextColor={Colors.placeholder}
                style={{ color: Colors.foreground, paddingVertical: 6 }}
              />
            )}
            {areaResults.map((a) => (
              <TouchableOpacity key={a.id} onPress={() => { setArea(a); setAreaQuery(''); setAreaResults([]); }} style={{ paddingVertical: 6 }}>
                <Text style={{ color: Colors.foreground }}>{a.name}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TextInput
            value={maxPrice}
            onChangeText={setMaxPrice}
            placeholder="Max price in dollars (optional)"
            placeholderTextColor={Colors.placeholder}
            keyboardType="decimal-pad"
            style={{ borderWidth: 2, borderColor: Colors.borderOrange, borderRadius: Radius.lg, padding: Spacing.md, color: Colors.foreground, backgroundColor: Colors.panel }}
          />
          <Button label="Add rule" onPress={addRule} fullWidth />
        </>
      )}
    </ScreenShell>
  );
}

const card = {
  borderWidth: 2,
  borderRadius: Radius.lg,
  padding: Spacing.md,
  gap: 6,
  ...Shadow.card,
} as const;
