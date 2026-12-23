import React, { useCallback, useState } from 'react';
import { View, Text, TextInput, Linking } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { SkeletonList } from '@/components/Skeleton';
import { walletApi } from '@/api/wallet';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { nabbitAlert } from '@/components/NabbitModal';

export function PayoutScreen() {
  useTheme();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [earnings, setEarnings] = useState(0);
  const [amount, setAmount] = useState('');
  const [connectStatus, setConnectStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [earningsRes, connect] = await Promise.all([
        walletApi.earnings(),
        walletApi.connectStatus(),
      ]);
      setEarnings(earningsRes?.availableCents ?? 0);
      setConnectStatus(connect?.connectStatus ?? earningsRes?.connectStatus ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function onboard() {
    setBusy(true);
    try {
      const { url } = await walletApi.connectOnboard();
      if (!url) throw new Error('Payout setup did not return a Stripe link.');
      await Linking.openURL(url);
    } catch (e: any) {
      nabbitAlert('Could not start payout setup', e?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    const cents = Math.round(parseFloat(amount.replace(/[^0-9.]/g, '')) * 100);
    if (!cents || cents <= 0) { nabbitAlert('Enter an amount'); return; }
    setBusy(true);
    try {
      await walletApi.withdraw(cents);
      setAmount('');
      await load();
      nabbitAlert('Withdrawal started', 'Funds usually arrive in 1–2 business days.');
    } catch (e: any) {
      nabbitAlert('Could not withdraw', e?.message ?? 'Finish payout setup, then try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenShell title="Payouts" subtitle="Stripe Connect and withdrawals" onRefresh={load} refreshing={loading}>
      {loading ? <SkeletonList /> : (
        <>
          <View style={{ backgroundColor: Colors.panel, borderColor: Colors.borderOrange, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: 6 }}>
            <Text style={{ color: Colors.muted, fontSize: FontSize.xs, fontWeight: '700' }}>AVAILABLE EARNINGS</Text>
            <Text style={{ color: Colors.foreground, fontSize: FontSize.xl, fontWeight: '800' }}>${(earnings / 100).toFixed(2)}</Text>
            {connectStatus ? <Text style={{ color: Colors.muted }}>Payout status: {connectStatus}</Text> : null}
          </View>
          <Text style={{ color: Colors.text, fontSize: FontSize.sm, lineHeight: 20 }}>
            Stripe hosts identity verification for payouts. That page is Stripe, not the Nabbit website.
          </Text>
          <Button label="Set up or update payouts" onPress={onboard} loading={busy} fullWidth />
          <TextInput
            value={amount}
            onChangeText={setAmount}
            placeholder="Amount to withdraw"
            placeholderTextColor={Colors.placeholder}
            keyboardType="decimal-pad"
            accessibilityLabel="Withdrawal amount"
            style={{ borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.md, padding: Spacing.md, color: Colors.foreground, backgroundColor: Colors.panel2 }}
          />
          <Button label="Withdraw to bank" variant="secondary" onPress={withdraw} loading={busy} fullWidth />
        </>
      )}
    </ScreenShell>
  );
}
