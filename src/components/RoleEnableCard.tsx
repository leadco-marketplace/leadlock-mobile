import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { accountApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { Button } from '@/components/Button';
import { nabbitAlert } from '@/components/NabbitModal';

export function RoleEnableCard({
  missing,
}: {
  missing: 'buyer' | 'provider';
}) {
  useTheme();
  const { refreshProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const sell = missing === 'provider';

  async function enable() {
    setBusy(true);
    try {
      await accountApi.enableRole(missing);
      await refreshProfile();
    } catch (e: any) {
      nabbitAlert('Could not enable this side', e?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }]}>
      <Text style={styles.emoji}>{sell ? '💼' : '🎯'}</Text>
      <Text style={[styles.title, { color: Colors.foreground }]}>
        {sell ? 'Sell your leads' : 'Buy leads too'}
      </Text>
      <Text style={[styles.body, { color: Colors.muted }]}>
        {sell
          ? 'Turn extra jobs into income. Enable selling to submit leads, text them in, and get paid when they sell.'
          : 'Browse live jobs in your trades and unlock the ones you want. Enable buying to use the live feed and wallet.'}
      </Text>
      <Button
        label={busy ? 'Enabling…' : sell ? 'Enable selling' : 'Enable buying'}
        onPress={enable}
        loading={busy}
        fullWidth
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    gap: Spacing.sm,
    alignItems: 'stretch',
  },
  emoji: { fontSize: 36, textAlign: 'center' },
  title: { fontSize: FontSize.lg, fontWeight: '800', textAlign: 'center' },
  body: { fontSize: FontSize.sm, lineHeight: 20, textAlign: 'center', marginBottom: Spacing.sm },
});
