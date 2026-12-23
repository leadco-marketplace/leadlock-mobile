import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, Pressable, Platform, ActivityIndicator } from 'react-native';
import { useStripe } from '@stripe/stripe-react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Button } from '@/components/Button';
import { nabbitAlert } from '@/components/NabbitModal';
import { walletApi, type BonusOffer, type CashAppStatus } from '@/api/wallet';
import { ensureStripe, walletPaySheetOptions, cardDepositMethod, waitForPaymentIntent, cashAppFailureMessage } from '@/lib/stripePay';
import { formatMoney } from '@/lib/money';
import { friendlyMessage } from '@/lib/friendlyError';
import { errorCodeOf, reportClientEvent, reportPaymentSheetError } from '@/lib/clientEvents';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

const QUICK = [2500, 5000, 10000, 20000];

function bonusFor(amountCents: number, offer: BonusOffer | null): number {
  if (!offer?.enabled) return 0;
  const percent = offer.percent && offer.percent > 0
    ? offer.percent
    : (offer.minDepositCents && offer.bonusCents
      ? (offer.bonusCents / offer.minDepositCents) * 100
      : 0);
  if (percent <= 0) return 0;
  let bonus = Math.floor((amountCents * percent) / 100);
  if (offer.capCents && offer.capCents > 0) bonus = Math.min(bonus, offer.capCents);
  return Math.max(0, bonus);
}

export function TopUpSheet({
  visible,
  onClose,
  onDeposited,
}: {
  visible: boolean;
  onClose: () => void;
  onDeposited: () => void;
}) {
  useTheme();
  const { initPaymentSheet, presentPaymentSheet, confirmPayment, retrievePaymentIntent } = useStripe();
  const [offer, setOffer] = useState<BonusOffer | null>(null);
  const [status, setStatus] = useState<CashAppStatus | null>(null);
  const [selected, setSelected] = useState(10000);
  const [custom, setCustom] = useState('');
  const [method, setMethod] = useState<'card' | 'cashapp'>('card');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    walletApi.bonusOffer().then(setOffer).catch(() => setOffer(null));
    walletApi.cashAppStatus().then(setStatus).catch(() => setStatus(null));
  }, [visible]);

  const amountCents = useMemo(() => {
    if (custom.trim()) {
      const dollars = parseFloat(custom.replace(/[^0-9.]/g, ''));
      return isFinite(dollars) ? Math.round(dollars * 100) : 0;
    }
    return selected;
  }, [custom, selected]);

  const bonus = bonusFor(amountCents, offer);
  const credit = amountCents + bonus;
  const ends = offer?.endsAt ? new Date(offer.endsAt) : null;
  const endsLabel = ends && !isNaN(ends.getTime())
    ? ends.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  async function pay() {
    if (amountCents < 2000) {
      nabbitAlert('Minimum deposit', 'The minimum deposit is $20.');
      return;
    }
    if (amountCents > 2_000_000) {
      nabbitAlert('Maximum deposit', 'The maximum single deposit is $20,000.');
      return;
    }
    if (status && !status.allowed) {
      nabbitAlert('Deposit unavailable', 'Instant deposits are not available on this account yet. Open Wallet to use a bank transfer.');
      return;
    }
    if (status?.perDepositCapCents && amountCents > status.perDepositCapCents) {
      nabbitAlert('Deposit limit', `The most you can deposit instantly right now is ${formatMoney(status.perDepositCapCents)}.`);
      return;
    }
    setBusy(true);
    try {
      const apiMethod = method === 'cashapp' ? 'cashapp' : cardDepositMethod();
      const intent = await walletApi.depositIntent(amountCents, apiMethod);
      await ensureStripe(intent.publishableKey);
      if (method === 'cashapp') {
        const { error: cashErr } = await confirmPayment(intent.clientSecret, { paymentMethodType: 'CashApp' });
        if (cashErr) {
          reportPaymentSheetError(cashErr, 'cashapp', 'TopUpSheet', amountCents);
          nabbitAlert('Cash App payment not completed', cashAppFailureMessage(cashErr));
          return;
        }
        const outcome = await waitForPaymentIntent(retrievePaymentIntent, intent.clientSecret);
        if (outcome === 'canceled' || outcome === 'failed') {
          nabbitAlert('Cash App payment not completed', 'Cash App payment was not completed. Your wallet was not changed.');
          return;
        }
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onDeposited();
        onClose();
        nabbitAlert(
          outcome === 'succeeded' ? 'Deposit received' : 'Deposit pending',
          outcome === 'succeeded' ? 'Funds are being added to your wallet.' : 'Cash App approved the payment. Your balance will update in a moment.',
        );
        return;
      }
      const { error: initErr } = await initPaymentSheet({
        ...walletPaySheetOptions('payment'),
        paymentIntentClientSecret: intent.clientSecret,
        customerId: intent.customerId,
        customerEphemeralKeySecret: intent.ephemeralKey,
        applePay: method === 'card' && Platform.OS === 'ios' ? { merchantCountryCode: 'US' } : undefined,
        googlePay: method === 'card' && Platform.OS === 'android' ? { merchantCountryCode: 'US', testEnv: __DEV__ } : undefined,
      });
      if (initErr) {
        reportPaymentSheetError(initErr, 'payment_sheet_init', 'TopUpSheet', amountCents);
        nabbitAlert('Payment error', initErr.message ?? 'Could not start the deposit.');
        return;
      }
      const { error: payErr } = await presentPaymentSheet();
      if (payErr) {
        reportPaymentSheetError(payErr, Platform.OS === 'ios' ? 'apple_pay' : 'google_pay', 'TopUpSheet', amountCents);
        if (payErr.code !== 'Canceled') nabbitAlert('Payment not completed', payErr.message ?? 'Please try again.');
        return;
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDeposited();
      onClose();
      nabbitAlert('Deposit received', 'Funds are being added to your wallet.');
    } catch (e) {
      reportClientEvent({ errorCode: errorCodeOf(e, 'top_up_failed'), step: 'top_up', screen: 'TopUpSheet', amountCents });
      nabbitAlert('Deposit failed', friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }]} onPress={() => {}}>
          <Text style={[styles.title, { color: Colors.foreground }]}>Top up</Text>
          <Text style={{ color: Colors.muted, fontSize: FontSize.sm }}>
            Add credits with {Platform.OS === 'ios' ? 'Apple Pay' : 'Google Pay'}, a card{status?.allowed !== false ? ', or Cash App' : ''}.
          </Text>

          <View style={styles.row}>
            {QUICK.map((cents) => {
              const on = !custom && selected === cents;
              return (
                <TouchableOpacity
                  key={cents}
                  onPress={() => { setCustom(''); setSelected(cents); }}
                  style={[styles.amount, { borderColor: on ? Colors.orange : Colors.border2, backgroundColor: on ? Colors.glowBg : Colors.panel2 }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={{ color: on ? Colors.orange : Colors.foreground, fontWeight: '800' }}>{formatMoney(cents)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TextInput
            value={custom}
            onChangeText={setCustom}
            placeholder="Custom amount"
            placeholderTextColor={Colors.placeholder}
            keyboardType="decimal-pad"
            accessibilityLabel="Custom top-up amount"
            style={[styles.input, { color: Colors.foreground, borderColor: Colors.border2, backgroundColor: Colors.panel2 }]}
          />

          {offer?.enabled && bonus > 0 ? (
            <Text style={{ color: Colors.foreground, fontWeight: '700' }}>
              Pay {formatMoney(amountCents)}, get {formatMoney(credit)} in credits
              {endsLabel ? ` · ends ${endsLabel}` : ''}
            </Text>
          ) : null}

          {status?.allowed !== false ? (
            <View style={styles.row}>
              {([
                ['card', Platform.OS === 'ios' ? 'Apple Pay / Card' : 'Google Pay / Card'],
                ['cashapp', 'Cash App'],
              ] as const).map(([key, label]) => (
                <TouchableOpacity
                  key={key}
                  onPress={() => setMethod(key)}
                  style={[styles.method, { borderColor: method === key ? Colors.orange : Colors.border2 }]}
                >
                  <Text style={{ color: method === key ? Colors.orange : Colors.muted, fontWeight: '700', fontSize: FontSize.xs }}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          <TouchableOpacity onPress={pay} disabled={busy} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Continue to payment">
            <LinearGradient colors={['#1d4ed8', '#22d3ee']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.pay}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.payText}>Continue to payment</Text>}
            </LinearGradient>
          </TouchableOpacity>
          <Button label="Cancel" variant="secondary" onPress={onClose} fullWidth />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(8,16,30,0.55)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, borderWidth: 1, padding: Spacing.lg, gap: Spacing.sm, paddingBottom: Spacing.xl },
  title: { fontSize: FontSize.lg, fontWeight: '800' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  amount: { width: '47%', borderWidth: 1.5, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 12 },
  method: { flex: 1, borderWidth: 1, borderRadius: Radius.md, paddingVertical: 10, alignItems: 'center' },
  pay: { borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center' },
  payText: { color: '#fff', fontWeight: '800', fontSize: FontSize.md },
});
