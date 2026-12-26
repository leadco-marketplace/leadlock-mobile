import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useStripe } from '@stripe/stripe-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonList } from '@/components/Skeleton';
import { nabbitAlert } from '@/components/NabbitModal';
import { walletApi, type SavedCard } from '@/api/wallet';
import { ensureStripe, walletPaySheetOptions, STRIPE_UNAVAILABLE_MESSAGE } from '@/lib/stripePay';
import { friendlyMessage } from '@/lib/friendlyError';
import { errorCodeOf, reportClientEvent, reportPaymentSheetError } from '@/lib/clientEvents';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

const DEFAULT_KEY = 'nabbit_default_card_id';

export function SavedCardsScreen() {
  useTheme();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [defaultId, setDefaultId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [res, stored] = await Promise.all([
        walletApi.paymentMethods(),
        AsyncStorage.getItem(DEFAULT_KEY),
      ]);
      const methods = res?.methods ?? [];
      const apiDefault = methods.find((c) => c.isDefault)?.id ?? null;
      setCards(methods);
      setDefaultId(apiDefault ?? stored ?? methods[0]?.id ?? null);
      setError(res ? null : 'Saved cards will appear here once the billing API accepts the app session.');
    } catch (e: any) {
      setError(friendlyMessage(e, 'Could not load cards.'));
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
        nabbitAlert('Add a card', 'Card setup is not available on this account yet. You can still pay with Apple Pay, Google Pay, or a card at checkout.');
        return;
      }
      if (!(await ensureStripe(intent.publishableKey))) {
        nabbitAlert('Could not add card', STRIPE_UNAVAILABLE_MESSAGE);
        return;
      }
      const { error: initErr } = await initPaymentSheet({
        ...walletPaySheetOptions('setup'),
        setupIntentClientSecret: intent.clientSecret,
        customerId: intent.customerId,
        customerEphemeralKeySecret: intent.ephemeralKey,
      });
      if (initErr) {
        reportPaymentSheetError(initErr, 'payment_sheet_init', 'SavedCards');
        nabbitAlert('Could not add card', initErr.message ?? 'Please try again.');
        return;
      }
      const { error: payErr } = await presentPaymentSheet();
      if (payErr) {
        reportPaymentSheetError(payErr, 'payment_sheet', 'SavedCards');
        if (payErr.code !== 'Canceled') nabbitAlert('Could not add card', payErr.message ?? 'Please try again.');
        return;
      }
      await load();
    } catch (e: any) {
      reportClientEvent({ errorCode: errorCodeOf(e, 'card_setup_failed'), step: 'payment_sheet', screen: 'SavedCards' });
      nabbitAlert('Could not add card', friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function remove(card: SavedCard) {
    nabbitAlert('Remove card', `Remove ${(card.brand ?? 'card').toUpperCase()} ending in ${card.last4 ?? '••••'}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await walletApi.deletePaymentMethod(card.id);
            if (defaultId === card.id) await AsyncStorage.removeItem(DEFAULT_KEY);
            await load();
          } catch (e: any) {
            nabbitAlert('Could not remove card', friendlyMessage(e));
          }
        },
      },
    ]);
  }

  async function setDefault(card: SavedCard) {
    try {
      const remote = await walletApi.setDefaultPaymentMethod(card.id);
      await AsyncStorage.setItem(DEFAULT_KEY, card.id);
      setDefaultId(card.id);
      if (!remote) {
        nabbitAlert(
          'Default card saved on this phone',
          `${(card.brand ?? 'Card').toUpperCase()} ending in ${card.last4 ?? '••••'} is marked as your default here. Checkout still lets you pick Apple Pay, Google Pay, or another card.`,
        );
      }
    } catch (e: any) {
      nabbitAlert('Could not set default', friendlyMessage(e));
    }
  }

  return (
    <ScreenShell title="Saved cards" subtitle="Add, remove, or choose a default card" onRefresh={load} refreshing={loading}>
      {loading ? <SkeletonList /> : (
        <>
          {error ? <Text style={{ color: Colors.warn }}>{error}</Text> : null}
          {cards.length === 0 ? (
            <EmptyState emoji="💳" title="No saved cards" body="Add a card to pay faster the next time you unlock a lead or deposit." />
          ) : cards.map((c) => {
            const isDefault = c.id === defaultId;
            return (
              <View key={c.id} style={{ backgroundColor: Colors.panel, borderRadius: Radius.lg, borderWidth: 1, borderColor: isDefault ? Colors.orange : Colors.border2, padding: Spacing.md, gap: Spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{(c.brand ?? 'Card').toUpperCase()} ···· {c.last4 ?? '••••'}</Text>
                    {c.expMonth ? <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>Expires {c.expMonth}/{c.expYear}</Text> : null}
                  </View>
                  {isDefault ? (
                    <Text style={{ color: Colors.orange, fontWeight: '800', fontSize: FontSize.xs }}>Default</Text>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', gap: Spacing.md }}>
                  {!isDefault ? (
                    <TouchableOpacity onPress={() => setDefault(c)} accessibilityRole="button" accessibilityLabel="Set as default card">
                      <Text style={{ color: Colors.orange, fontWeight: '700' }}>Set as default</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity onPress={() => remove(c)} accessibilityRole="button" accessibilityLabel="Remove card">
                    <Text style={{ color: Colors.danger, fontWeight: '700' }}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
          <Button label={busy ? 'Opening…' : 'Add a card'} onPress={addCard} loading={busy} fullWidth />
        </>
      )}
    </ScreenShell>
  );
}
