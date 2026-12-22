import React, { useCallback, useState } from 'react';
import { View, Text, Alert, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useStripe } from '@stripe/stripe-react-native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonList } from '@/components/Skeleton';
import { walletApi, type SavedCard } from '@/api/wallet';
import { ensureStripe, walletPaySheetOptions } from '@/lib/stripePay';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

export function SavedCardsScreen() {
  useTheme();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await walletApi.paymentMethods();
      setCards(res?.methods ?? []);
      setError(res ? null : 'Saved cards will appear here once the billing API accepts the app session.');
    } catch (e: any) {
      setError(e?.message ?? 'Could not load cards.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function addCard() {
    setBusy(true);
    try {
      const intent = await walletApi.setupIntent();
      if (!intent?.clientSecret) {
        Alert.alert('Add a card', 'Card setup is not available on this account yet. You can still pay with Apple Pay, Google Pay, or a card at checkout.');
        return;
      }
      await ensureStripe(intent.publishableKey);
      const { error: initErr } = await initPaymentSheet({
        ...walletPaySheetOptions('setup'),
        setupIntentClientSecret: intent.clientSecret,
        customerId: intent.customerId,
        customerEphemeralKeySecret: intent.ephemeralKey,
      });
      if (initErr) throw new Error(initErr.message);
      const { error: payErr } = await presentPaymentSheet();
      if (payErr && payErr.code !== 'Canceled') throw new Error(payErr.message);
      await load();
    } catch (e: any) {
      Alert.alert('Could not add card', e?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await walletApi.deletePaymentMethod(id);
      await load();
    } catch (e: any) {
      Alert.alert('Could not remove card', e?.message ?? 'Please try again.');
    }
  }

  return (
    <ScreenShell title="Saved cards" subtitle="Cards on file for checkout" onRefresh={load} refreshing={loading}>
      {loading ? <SkeletonList /> : (
        <>
          {error ? <Text style={{ color: Colors.warn }}>{error}</Text> : null}
          {cards.length === 0 ? (
            <EmptyState emoji="💳" title="No saved cards" body="Add a card to pay faster the next time you unlock a lead or deposit." />
          ) : cards.map((c) => (
            <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.panel, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border2, padding: Spacing.md }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{(c.brand ?? 'Card').toUpperCase()} ···· {c.last4 ?? '••••'}</Text>
                {c.expMonth ? <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>Expires {c.expMonth}/{c.expYear}</Text> : null}
              </View>
              <TouchableOpacity onPress={() => remove(c.id)} accessibilityRole="button" accessibilityLabel="Remove card">
                <Text style={{ color: Colors.danger, fontWeight: '700' }}>Remove</Text>
              </TouchableOpacity>
            </View>
          ))}
          <Button label={busy ? 'Opening…' : 'Add a card'} onPress={addCard} loading={busy} fullWidth />
        </>
      )}
    </ScreenShell>
  );
}
