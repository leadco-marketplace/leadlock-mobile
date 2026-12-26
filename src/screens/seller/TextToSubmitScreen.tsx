import React, { useCallback, useState } from 'react';
import { View, Text } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { SkeletonList } from '@/components/Skeleton';
import { sellerApi, type ProviderSmsState } from '@/api/seller';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { nabbitAlert } from '@/components/NabbitModal';

export function TextToSubmitScreen() {
  useTheme();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<ProviderSmsState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await sellerApi.sms());
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load Text-to-Submit.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function enable() {
    setBusy(true);
    try {
      await sellerApi.enableSms();
      await load();
    } catch (e: any) {
      nabbitAlert('Could not enable Text-to-Submit', e?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const number = state?.channel?.phone_number ?? null;

  return (
    <ScreenShell title="Text to Submit" subtitle="Send a lead by SMS" onRefresh={load} refreshing={loading}>
      {loading ? <SkeletonList /> : (
        <>
          {error ? <Text style={{ color: Colors.danger }}>{error}</Text> : null}
          <View style={{ backgroundColor: Colors.panel, borderColor: Colors.borderOrange, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm }}>
            <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: FontSize.md }}>How it works</Text>
            <Text style={{ color: Colors.text, fontSize: FontSize.sm, lineHeight: 20 }}>
              Text the customer's name, phone, city, and job to your dedicated Nabbit number. We turn that message into a live lead. The first 90 days are free, then a monthly fee comes out of earnings.
            </Text>
          </View>
          {number ? (
            <View style={{ backgroundColor: Colors.panel, borderColor: Colors.border2, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm }}>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs, fontWeight: '700' }}>YOUR SUBMIT NUMBER</Text>
              <Text style={{ color: Colors.foreground, fontSize: FontSize.xl, fontWeight: '800' }}>{number}</Text>
              <Button
                label="Copy number"
                variant="secondary"
                onPress={async () => {
                  await Clipboard.setStringAsync(number);
                  nabbitAlert('Copied', 'Your Text-to-Submit number is on the clipboard.');
                }}
                fullWidth
              />
            </View>
          ) : (
            <Button label={busy ? 'Enabling…' : 'Enable Text-to-Submit'} onPress={enable} loading={busy} fullWidth />
          )}
          {(state?.messages?.length ?? 0) > 0 && (
            <View style={{ gap: Spacing.sm }}>
              <Text style={{ color: Colors.foreground, fontWeight: '800' }}>Recent texts</Text>
              {state!.messages.slice(0, 12).map((m) => (
                <View key={m.id} style={{ backgroundColor: Colors.panel2, borderRadius: Radius.md, padding: Spacing.sm }}>
                  <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>{m.direction} · {new Date(m.created_at).toLocaleString()}</Text>
                  <Text style={{ color: Colors.foreground, marginTop: 4 }}>{m.body}</Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </ScreenShell>
  );
}
