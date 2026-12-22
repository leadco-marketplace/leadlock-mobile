import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { SkeletonList } from '@/components/Skeleton';
import { categoriesApi, areasApi, type ServiceCategory, type ServiceArea } from '@/lib/api';
import { sellerApi, type ProviderService } from '@/api/seller';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

export function ProviderAreasScreen() {
  useTheme();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<ProviderService[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ServiceArea[]>([]);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [cats, svcs] = await Promise.all([
        categoriesApi.getAll(),
        sellerApi.services(),
      ]);
      setCategories(cats);
      setServices(svcs ?? []);
      setError(svcs ? null : 'Trades and areas will sync when the seller services API accepts the app session.');
    } catch (e: any) {
      setError(e?.message ?? 'Could not load trades.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const selectedNames = useMemo(() => new Set(services.map((s) => s.category)), [services]);

  function toggleCat(name: string) {
    setActiveCat(name);
    setServices((prev) => prev.some((s) => s.category === name)
      ? prev.filter((s) => s.category !== name)
      : [...prev, { category: name, area_ids: [] }]);
  }

  async function search(q: string) {
    setQuery(q);
    if (q.trim().length < 2) { setResults([]); return; }
    try { setResults(await areasApi.search(q.trim())); } catch { setResults([]); }
  }

  function addArea(area: ServiceArea) {
    if (!activeCat) return;
    setServices((prev) => prev.map((s) => s.category === activeCat
      ? { ...s, area_ids: s.area_ids.includes(area.id) ? s.area_ids : [...s.area_ids, area.id] }
      : s));
    setQuery('');
    setResults([]);
  }

  async function save() {
    setSaving(true);
    try {
      await sellerApi.saveServices(services);
      Alert.alert('Saved', 'Your trades and areas are updated.');
    } catch (e: any) {
      Alert.alert('Could not save', e?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScreenShell title="My Categories & Areas" subtitle="Where you sell leads" onRefresh={load} refreshing={loading}>
      {loading ? <SkeletonList /> : (
        <>
          {error ? <Text style={{ color: Colors.warn }}>{error}</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {categories.map((c) => {
              const on = selectedNames.has(c.name);
              return (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => toggleCat(c.name)}
                  style={{ borderWidth: 1, borderColor: on ? Colors.orange : Colors.border2, backgroundColor: on ? Colors.glowBg : Colors.panel, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 6 }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={{ color: on ? Colors.orange : Colors.muted, fontSize: FontSize.xs, fontWeight: '700' }}>{c.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {activeCat ? (
            <View style={{ gap: Spacing.sm }}>
              <Text style={{ color: Colors.foreground, fontWeight: '700' }}>Areas for {activeCat}</Text>
              <TextInput
                value={query}
                onChangeText={search}
                placeholder="Search a city"
                placeholderTextColor={Colors.placeholder}
                style={{ borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.md, padding: Spacing.md, color: Colors.foreground }}
              />
              {results.map((a) => (
                <TouchableOpacity key={a.id} onPress={() => addArea(a)} style={{ paddingVertical: 8 }}>
                  <Text style={{ color: Colors.foreground }}>{a.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          <Button label={saving ? 'Saving…' : 'Save trades and areas'} onPress={save} loading={saving} fullWidth />
        </>
      )}
    </ScreenShell>
  );
}
