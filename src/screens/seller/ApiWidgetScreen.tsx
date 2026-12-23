import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonList } from '@/components/Skeleton';
import { sellerApi, type ProviderApiKey, type ProviderLandingPage } from '@/api/seller';
import { BASE } from '@/api/client';
import { openExternal } from '@/lib/openLink';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { ApiError } from '@/api/client';
import { nabbitAlert } from '@/components/NabbitModal';

function maskKey(prefix: string) {
  return `${prefix}••••••••••••••••••••••`;
}

function widgetSnippet(prefix: string, category?: string | null) {
  return `<!-- Paste this anywhere on your page -->
<script
  src="${BASE}/widget.js"
  data-key="${prefix}..."
  data-category="${category ?? ''}"
  data-theme="dark"
></script>`;
}

export function ApiWidgetScreen() {
  useTheme();
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<ProviderApiKey[]>([]);
  const [pages, setPages] = useState<ProviderLandingPage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [keyRes, pageRes] = await Promise.all([
        sellerApi.apiKeys(),
        sellerApi.landingPages(),
      ]);
      setKeys(keyRes.keys ?? []);
      setPages((pageRes.pages ?? []).filter((p) => p.active !== false));
    } catch (e: any) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 401 || status === 403) {
        setError('This account cannot load API keys yet. The backend must accept the app session on GET /api/provider/api-keys and GET /api/provider/landing-pages.');
      } else {
        setError(e?.message ?? 'Could not load API keys.');
      }
      setKeys([]);
      setPages([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function copy(label: string, value: string) {
    await Clipboard.setStringAsync(value);
    nabbitAlert('Copied', `${label} is on the clipboard.`);
  }

  const primary = keys[0];
  const snippet = widgetSnippet(primary?.key_prefix ?? 'YOUR_KEY', primary?.category);

  return (
    <ScreenShell title="API & Widget" subtitle="Read-only keys, embed code, and landing pages" onRefresh={load} refreshing={loading}>
      {loading ? <SkeletonList /> : (
        <>
          {error ? <Text style={{ color: Colors.danger }}>{error}</Text> : null}

          <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: FontSize.md }}>API keys</Text>
          {keys.length === 0 && !error ? (
            <EmptyState emoji="🔑" title="No API keys yet" body="Create a key on the desktop API & Widget page. The full secret is shown only once." />
          ) : keys.map((k) => {
            const masked = maskKey(k.key_prefix);
            return (
              <View key={k.id} style={{ backgroundColor: Colors.panel, borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm }}>
                <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{k.label}</Text>
                <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>{k.category}{k.service_areas?.name ? ` · ${k.service_areas.name}` : ''}</Text>
                <Text selectable style={{ color: Colors.foreground, fontFamily: 'Courier', fontSize: FontSize.sm }}>{masked}</Text>
                <Button label="Copy masked key" variant="secondary" onPress={() => copy('Masked API key', masked)} />
              </View>
            );
          })}

          <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: FontSize.md }}>Widget embed</Text>
          <View style={{ backgroundColor: Colors.panel, borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm }}>
            <Text selectable style={{ color: Colors.text, fontSize: FontSize.xs, lineHeight: 18 }}>{snippet}</Text>
            <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button label="Copy snippet" variant="secondary" onPress={() => copy('Widget snippet', snippet)} fullWidth />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label="Share"
                  onPress={() => Share.share({ message: snippet }).catch(() => {})}
                  fullWidth
                />
              </View>
            </View>
            <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>
              The snippet uses the key prefix. Paste the full secret from desktop if the widget needs the complete key.
            </Text>
          </View>

          <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: FontSize.md }}>Landing pages</Text>
          {pages.length === 0 && !error ? (
            <EmptyState emoji="📄" title="No landing pages" body="Create and edit landing pages on desktop. Existing pages will show here with an open link." />
          ) : pages.map((p) => {
            const url = `${BASE}/lp/${p.slug}`;
            return (
              <View key={p.id} style={{ backgroundColor: Colors.panel, borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.lg, padding: Spacing.md, gap: 6 }}>
                <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{p.business_name}</Text>
                <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>{p.headline ?? p.slug} · {p.view_count ?? 0} views</Text>
                <TouchableOpacity onPress={() => openExternal(url)} accessibilityRole="link" accessibilityLabel={`Open ${p.business_name}`}>
                  <Text style={{ color: Colors.orange, fontWeight: '700' }}>Open page</Text>
                </TouchableOpacity>
              </View>
            );
          })}

          <Button
            label="Manage on desktop"
            variant="secondary"
            onPress={() => openExternal(`${BASE}/provider-api`)}
            fullWidth
          />
        </>
      )}
    </ScreenShell>
  );
}
