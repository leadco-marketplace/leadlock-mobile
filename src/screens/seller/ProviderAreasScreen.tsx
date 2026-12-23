import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { SkeletonList } from '@/components/Skeleton';
import { nabbitAlert } from '@/components/NabbitModal';
import { categoriesApi, areasApi, leadsApi, type ServiceCategory, type ServiceArea } from '@/lib/api';
import { sellerApi, type ProviderService } from '@/api/seller';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { friendlyMessage } from '@/lib/friendlyError';

export function ProviderAreasScreen() {
  useTheme();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<ProviderService[]>([]);
  const [volume, setVolume] = useState<Record<string, number>>({});
  const [catQuery, setCatQuery] = useState('');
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
      const counts: Record<string, number> = {};
      const hasVolume = (cats ?? []).some((c) => c.lead_volume_30d != null && Number.isFinite(Number(c.lead_volume_30d)));
      if (hasVolume) {
        for (const c of cats ?? []) counts[c.name] = Number(c.lead_volume_30d ?? 0) || 0;
      } else {
        const leads = await leadsApi.getLive().catch(() => []);
        for (const lead of leads ?? []) {
          const name = lead.service_category;
          if (name) counts[name] = (counts[name] ?? 0) + 1;
        }
      }
      setCategories(cats);
      setServices(svcs ?? []);
      setVolume(counts);
      setError(svcs ? null : 'Trades and areas will sync when the seller services API accepts the app session.');
    } catch (e: any) {
      setError(friendlyMessage(e, 'Could not load trades.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const selectedNames = useMemo(() => new Set(services.map((s) => s.category)), [services]);

  const selectedCats = useMemo(
    () => categories.filter((c) => selectedNames.has(c.name)),
    [categories, selectedNames],
  );

  const topCats = useMemo(() => {
    return [...categories]
      .sort((a, b) => (volume[b.name] ?? 0) - (volume[a.name] ?? 0) || a.name.localeCompare(b.name))
      .slice(0, 10);
  }, [categories, volume]);

  const searchCats = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    if (!q) return [];
    return categories.filter((c) => c.name.toLowerCase().includes(q) || (c.group_name ?? '').toLowerCase().includes(q));
  }, [categories, catQuery]);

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
      nabbitAlert('Saved', 'Your trades and areas are updated.');
    } catch (e: any) {
      nabbitAlert('Could not save', friendlyMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function Chip({ name }: { name: string }) {
    const on = selectedNames.has(name);
    return (
      <TouchableOpacity
        onPress={() => toggleCat(name)}
        style={{
          borderWidth: on ? 2 : 1,
          borderColor: on ? Colors.orange : Colors.border2,
          backgroundColor: on ? Colors.glowBg : Colors.panel,
          borderRadius: Radius.full,
          paddingHorizontal: 12,
          paddingVertical: 8,
        }}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`${name}${on ? ', selected' : ''}`}
      >
        <Text style={{ color: on ? Colors.orange : Colors.muted, fontSize: FontSize.xs, fontWeight: '800' }}>
          {on ? '✓ ' : ''}{name}
        </Text>
      </TouchableOpacity>
    );
  }

  const visible = catQuery.trim() ? searchCats : topCats;

  return (
    <ScreenShell title="My Categories & Areas" subtitle="Where you sell leads" onRefresh={load} refreshing={loading}>
      {loading ? <SkeletonList /> : (
        <>
          {error ? <Text style={{ color: Colors.warn }}>{error}</Text> : null}
          <TextInput
            value={catQuery}
            onChangeText={setCatQuery}
            placeholder="Search categories"
            placeholderTextColor={Colors.placeholder}
            accessibilityLabel="Search categories"
            style={{ borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.md, padding: Spacing.md, color: Colors.foreground, backgroundColor: Colors.panel }}
          />

          {selectedCats.length > 0 ? (
            <View style={{ gap: Spacing.sm }}>
              <Text style={{ color: Colors.foreground, fontWeight: '800' }}>Your categories</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {selectedCats.map((c) => <Chip key={c.id} name={c.name} />)}
              </View>
            </View>
          ) : null}

          <View style={{ gap: Spacing.sm }}>
            <Text style={{ color: Colors.foreground, fontWeight: '800' }}>
              {catQuery.trim() ? 'Search results' : 'Top categories'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {visible.filter((c) => catQuery.trim() || !selectedNames.has(c.name)).map((c) => (
                <Chip key={c.id} name={c.name} />
              ))}
            </View>
            {!catQuery.trim() ? (
              <Text style={{ color: Colors.foreground, fontWeight: '800', marginTop: Spacing.sm }}>
                Don't see yours? Search any of 80+ categories above.
              </Text>
            ) : visible.length === 0 ? (
              <Text style={{ color: Colors.muted, fontSize: FontSize.sm }}>No categories match that search.</Text>
            ) : null}
          </View>

          {activeCat && selectedNames.has(activeCat) ? (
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
