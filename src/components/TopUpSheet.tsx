import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, Pressable, AppState, Platform } from 'react-native';
import { useStripe } from '@stripe/stripe-react-native';
import * as Haptics from 'expo-haptics';
import { Button } from '@/components/Button';
import { PaymentButtons } from '@/components/PaymentButtons';
import { nabbitAlert } from '@/components/NabbitModal';
import { walletApi, type BonusOffer, type CashAppStatus } from '@/api/wallet';
import { buyerPayMethods, paymentMethodsFrom } from '@/lib/payMethods';
import { ensureStripe, walletPaySheetOptions, cardDepositMethod, waitForPaymentIntent, cashAppFailureMessage, cashAppSdkErrorStillPending, verifyCashAppAfterSdkError, confirmPlatformPayWithAuth, paymentSheetCustomer, STRIPE_UNAVAILABLE_MESSAGE } from '@/lib/stripePay';
import { formatMoney } from '@/lib/money';
import { errorCodeOf, reportClientEvent, reportPaymentSheetError } from '@/lib/clientEvents';
import { routeIfPhoneUnverified } from '@/lib/openPhoneVerification';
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
  const { initPaymentSheet, presentPaymentSheet, confirmPayment, confirmPlatformPayPayment, retrievePaymentIntent, handleNextAction } = useStripe();
  const [offer, setOffer] = useState<BonusOffer | null>(null);
  const [status, setStatus] = useState<CashAppStatus | null>(null);
  const [selected, setSelected] = useState(10000);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [retryNote, setRetryNote] = useState<string | null>(null);
  const [methods, setMethods] = useState(() => buyerPayMethods(undefined));
  const pendingSecret = useRef<string | null>(null);
  const finishing = useRef(false);

  useEffect(() => {
    if (!visible) return;
    setRetryNote(null);
    setConfirming(false);
    setBusy(false);
    walletApi.bonusOffer().then(setOffer).catch(() => setOffer(null));
    walletApi.cashAppStatus().then((next) => {
      setStatus(next);
      setMethods(buyerPayMethods(paymentMethodsFrom(next)));
    }).catch(() => setStatus(null));
    walletApi.summary().then((summary) => {
      if (summary.paymentMethods) setMethods(buyerPayMethods(summary.paymentMethods));
    }).catch(() => {});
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

  function guardAmount(): boolean {
    if (amountCents < 2000) {
      nabbitAlert('Minimum deposit', 'The minimum deposit is $20.');
      return false;
    }
    if (amountCents > 2_000_000) {
      nabbitAlert('Maximum deposit', 'The maximum single deposit is $20,000.');
      return false;
    }
    if (status && !status.allowed) {
      nabbitAlert('Deposit unavailable', 'Deposits are not available on this account yet. Please try again later.');
      return false;
    }
    if (status?.perDepositCapCents && amountCents > status.perDepositCapCents) {
      nabbitAlert('Deposit limit', `The most you can deposit instantly right now is ${formatMoney(status.perDepositCapCents)}.`);
      return false;
    }
    return true;
  }

  async function finishCashApp(clientSecret: string) {
    if (finishing.current) return;
    finishing.current = true;
    setConfirming(true);
    try {
      const outcome = await waitForPaymentIntent(retrievePaymentIntent, clientSecret);
      if (outcome === 'canceled' || outcome === 'failed') {
        setRetryNote('Cash App payment was not completed. Try again or choose another method.');
        return;
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDeposited();
      onClose();
      nabbitAlert(
        outcome === 'succeeded' ? 'Deposit received' : 'Deposit pending',
        outcome === 'succeeded' ? 'Funds are being added to your wallet.' : 'Cash App approved the payment. Your balance will update in a moment.',
      );
    } finally {
      pendingSecret.current = null;
      finishing.current = false;
      setConfirming(false);
      setBusy(false);
    }
  }

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !pendingSecret.current || finishing.current) return;
      const secret = pendingSecret.current;
      retrievePaymentIntent(secret).then(({ paymentIntent }) => {
        const status = paymentIntent?.status;
        if (status === 'Succeeded' || status === 'Processing') {
          finishCashApp(secret).catch(() => {});
          return;
        }
        if (status === 'RequiresAction' || status === 'RequiresConfirmation' || !status) {
          setRetryNote('Still confirming your Cash App payment. If you approved it, your balance will update shortly. Do not pay again.');
          return;
        }
        pendingSecret.current = null;
        setConfirming(false);
        setBusy(false);
        setRetryNote('Payment was not completed. Try again or choose another method.');
      }).catch(() => {
        setRetryNote('Still confirming your Cash App payment. If you approved it, your balance will update shortly. Do not pay again.');
      });
    });
    return () => sub.remove();
  }, []);

  async function pay(kind: 'wallet' | 'cashapp' | 'card') {
    if (!guardAmount() || busy) return;
    setBusy(true);
    try {
      if (kind === 'cashapp') {
        const intent = await walletApi.depositIntent(amountCents, 'cashapp');
        if (!(await ensureStripe(intent.publishableKey))) {
          setRetryNote(STRIPE_UNAVAILABLE_MESSAGE);
          return;
        }
        pendingSecret.current = intent.clientSecret;
        setConfirming(true);
        const balanceBefore = (await walletApi.summary().catch(() => null))?.balanceCents ?? null;
        const { error: cashErr } = await confirmPayment(intent.clientSecret, { paymentMethodType: 'CashApp' });
        if (cashErr) {
          // The SDK error is not authoritative after the Cash App redirect.
          if (finishing.current) return;
          const verdict = await verifyCashAppAfterSdkError(retrievePaymentIntent, intent.clientSecret);
          if (finishing.current) return;
          let credited = false;
          if (verdict !== 'succeeded' && verdict !== 'processing' && balanceBefore != null) {
            for (let i = 0; i < 4 && !credited; i++) {
              const summary = await walletApi.summary().catch(() => null);
              if (summary && summary.balanceCents > balanceBefore) { credited = true; break; }
              await new Promise((resolve) => setTimeout(resolve, 800));
            }
          }
          if (credited || verdict === 'succeeded' || verdict === 'processing') {
            await finishCashApp(intent.clientSecret);
            return;
          }
          if (cashAppSdkErrorStillPending(verdict, cashErr)) {
            setRetryNote('Still confirming your Cash App payment. If you approved it, your balance will update shortly. Do not pay again.');
            for (let i = 0; i < 16; i++) {
              if (finishing.current) return;
              try {
                const { paymentIntent } = await retrievePaymentIntent(intent.clientSecret);
                const piStatus = paymentIntent?.status;
                if (piStatus === 'Succeeded' || piStatus === 'Processing') {
                  await finishCashApp(intent.clientSecret);
                  return;
                }
                if (balanceBefore != null) {
                  const summary = await walletApi.summary().catch(() => null);
                  if (summary && summary.balanceCents > balanceBefore) {
                    await finishCashApp(intent.clientSecret);
                    return;
                  }
                }
                if (piStatus === 'Canceled' || piStatus === 'RequiresPaymentMethod') {
                  pendingSecret.current = null;
                  setConfirming(false);
                  reportPaymentSheetError(cashErr, 'cashapp', 'TopUpSheet', amountCents);
                  setRetryNote(`${cashAppFailureMessage(cashErr)} Try again or choose another method.`);
                  setBusy(false);
                  return;
                }
              } catch { /* keep checking */ }
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
            if (balanceBefore != null) {
              const summary = await walletApi.summary().catch(() => null);
              if (summary && summary.balanceCents > balanceBefore) {
                await finishCashApp(intent.clientSecret);
                return;
              }
            }
            setConfirming(false);
            setRetryNote('Still confirming your Cash App payment. If you approved it, your balance will update shortly. Do not pay again.');
            return;
          }
          pendingSecret.current = null;
          setConfirming(false);
          reportPaymentSheetError(cashErr, 'cashapp', 'TopUpSheet', amountCents);
          setRetryNote(`${cashAppFailureMessage(cashErr)} Try again or choose another method.`);
          setBusy(false);
          return;
        }
        await finishCashApp(intent.clientSecret);
        return;
      }

      const intent = await walletApi.depositIntent(amountCents, cardDepositMethod());
      if (!(await ensureStripe(intent.publishableKey))) {
        setRetryNote(STRIPE_UNAVAILABLE_MESSAGE);
        return;
      }

      if (kind === 'wallet') {
        const walletResult = await confirmPlatformPayWithAuth({
          clientSecret: intent.clientSecret,
          amountCents,
          label: 'Nabbit Marketplace',
          publishableKey: intent.publishableKey,
          offerCard: true,
          confirmPlatformPayPayment,
          retrievePaymentIntent,
          handleNextAction,
        });
        if (!walletResult.ok) {
          reportPaymentSheetError(walletResult.error ?? { code: 'Failed' }, 'platform_pay', 'TopUpSheet', amountCents);
          setRetryNote(walletResult.message);
          nabbitAlert(
            walletResult.canceled ? 'Payment canceled' : 'Google Pay not completed',
            walletResult.message,
          );
          return;
        }
      } else {
        const { error: initErr } = await initPaymentSheet({
          ...walletPaySheetOptions('payment'),
          paymentIntentClientSecret: intent.clientSecret,
          ...paymentSheetCustomer(intent),
          applePay: undefined,
          googlePay: undefined,
          allowsDelayedPaymentMethods: false,
        });
        if (initErr) {
          reportPaymentSheetError(initErr, 'payment_sheet_init', 'TopUpSheet', amountCents);
          nabbitAlert('Payment error', initErr.message ?? 'Could not start the deposit.');
          return;
        }
        const { error: payErr } = await presentPaymentSheet();
        if (payErr) {
          reportPaymentSheetError(payErr, 'card', 'TopUpSheet', amountCents);
          setRetryNote(payErr.code === 'Canceled'
            ? 'Payment canceled. Try again or choose another method.'
            : 'Payment not completed. Try again or choose another method.');
          return;
        }
      }

      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDeposited();
      onClose();
      nabbitAlert('Deposit received', 'Funds are being added to your wallet.');
    } catch (e) {
      const code = errorCodeOf(e, 'top_up_failed');
      reportClientEvent({ errorCode: code, step: 'top_up', screen: 'TopUpSheet', amountCents });
      if (code === 'account_on_hold' || code === 'dispute_hold') return;
      if (routeIfPhoneUnverified(e)) {
        onClose();
        return;
      }
      setRetryNote('Deposit failed. Try again or choose another method.');
    } finally {
      if (!pendingSecret.current) setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }]} onPress={() => {}}>
          <Text style={[styles.title, { color: Colors.foreground }]}>Top up</Text>
          <Text style={{ color: Colors.muted, fontSize: FontSize.sm }}>
            Choose an amount, then pay with the button for that method.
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

          {confirming ? (
            <Text style={{ color: Colors.foreground, fontWeight: '700' }}>Confirming your deposit…</Text>
          ) : null}
          {retryNote && !confirming ? (
            <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{retryNote}</Text>
          ) : null}

          <PaymentButtons
            disabled={busy}
            busy={busy && !confirming}
            showWallet={methods.includes(Platform.OS === 'ios' ? 'applepay' : 'googlepay')}
            showCashApp={status?.allowed !== false && methods.includes('cashapp')}
            showCard={methods.includes('card')}
            walletLabel="topup"
            onWalletPay={() => { setRetryNote(null); pay('wallet'); }}
            onCashApp={() => { setRetryNote(null); pay('cashapp'); }}
            onCard={() => { setRetryNote(null); pay('card'); }}
          />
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
});
