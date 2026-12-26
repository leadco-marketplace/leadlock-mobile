import React, { useEffect, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { fetchAppConfig, gateForConfig, type VersionGate as Gate } from '@/lib/appConfig';
import { setVersionGateState } from '@/lib/versionGateState';
import { Colors, FontSize, Radius, Spacing } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';

export function VersionGate({ children }: { children: React.ReactNode }) {
  useTheme();
  const [gate, setGate] = useState<Gate>({ kind: 'none' });
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let alive = true;
    async function check() {
      const config = await fetchAppConfig();
      if (!alive) return;
      const next = gateForConfig(config);
      setGate(next);
      setVersionGateState({ ready: true, blocking: next.kind === 'required' });
    }
    setVersionGateState({ ready: false, blocking: false });
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  if (gate.kind === 'required') {
    return (
      <View style={[styles.block, { backgroundColor: Colors.bg }]}>
        <Text style={[styles.title, { color: Colors.foreground }]}>Update required</Text>
        <Text style={[styles.body, { color: Colors.text }]}>
          This version of the app is no longer supported. Update to keep buying leads, calling customers, and using your wallet.
        </Text>
        <TouchableOpacity
          style={[styles.button, { backgroundColor: Colors.accent, opacity: gate.storeUrl ? 1 : 0.5 }]}
          disabled={!gate.storeUrl}
          onPress={() => { if (gate.storeUrl) Linking.openURL(gate.storeUrl).catch(() => {}); }}
          activeOpacity={0.85}
        >
          <Text style={styles.buttonText}>Update</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {gate.kind === 'available' && !dismissed ? (
        <View style={[styles.banner, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: FontSize.sm }}>New version available</Text>
            <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 2 }}>
              Version {gate.latestVersion} is ready.
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => { if (gate.storeUrl) Linking.openURL(gate.storeUrl).catch(() => {}); }}
            disabled={!gate.storeUrl}
          >
            <Text style={{ color: Colors.accent, fontWeight: '800' }}>Update</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setDismissed(true)} accessibilityLabel="Dismiss update banner">
            <Text style={{ color: Colors.muted, fontWeight: '800', paddingLeft: 10 }}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg, gap: Spacing.md },
  title: { fontSize: 28, fontWeight: '800', textAlign: 'center' },
  body: { fontSize: FontSize.base, lineHeight: 22, textAlign: 'center' },
  button: { marginTop: Spacing.sm, borderRadius: Radius.md, paddingVertical: 14, paddingHorizontal: 36 },
  buttonText: { color: '#ffffff', fontWeight: '800', fontSize: FontSize.base },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginTop: 8,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
