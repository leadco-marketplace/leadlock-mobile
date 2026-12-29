import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, Platform, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useStripe } from '@stripe/stripe-react-native';
import * as Haptics from 'expo-haptics';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { SkeletonList } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { RoleEnableCard } from '@/components/RoleEnableCard';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { walletApi, type BonusOffer, type CashAppStatus, type SavedCard, type WalletHistoryItem } from '@/api/wallet';
import { buyerPayMethods, paymentMethodsFrom } from '@/lib/payMethods';
import { FreeLeadCard } from '@/components/FreeLeadCard';
import { TourTarget } from '@/components/TourTarget';
import { ensureStripe, walletPaySheetOptions, cardDepositMethod, waitForPaymentIntent, cashAppFailureMessage, cashAppSdkErrorStillPending, verifyCashAppAfterSdkError, paymentSheetCustomer, STRIPE_UNAVAILABLE_MESSAGE } from '@/lib/stripePay';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { nabbitAlert } from '@/components/NabbitModal';

import { formatMoney, formatSignedMoney } from '@/lib/money';
import { friendlyMessage } from '@/lib/friendlyError';
import { errorCodeOf, reportClientEvent, reportPaymentSheetError } from '@/lib/clientEvents';
import { routeIfPhoneUnverified } from '@/lib/openPhoneVerification';

function money(cents: number) {
  return formatMoney(cents);
}

export function WalletScreen() {
  useTheme();
  const { profile, refreshProfile } = useAuth();
  const navigation = useNavigation<any>();
  const { initPaymentSheet, presentPaymentSheet, confirmPayment, retrievePaymentIntent } = useStripe();
  const canBuy = !!profile?.can_buy || profile?.role === 'buyer' || profile?.role === 'admin';
  const canSell = !!profile?.can_sell || profile?.role === 'provider' || profile?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [balance, setBalance] = useState(0);
  const [bonus, setBonus] = useState(0);
  const [refundable, setRefundable] = useState(0);
  const [earnings, setEarnings] = useState(0);
  const [history, setHistory] = useState<WalletHistoryItem[]>([]);
  const [offer, setOffer] = useState<BonusOffer | null>(null);
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [status, setStatus] = useState<CashAppStatus | null>(null);
  const [method, setMethod] = useState<'card' | 'cashapp'>('card');
  const [retryNote, setRetryNote] = useState<string | null>(null);
  const [payMethods, setPayMethods] = useState(() => buyerPayMethods(undefined));
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState<number | 'custom' | 'refund' | 'repay' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [depositPending, setDepositPending] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [summary, cash, methods] = await Promise.all([
        walletApi.summary(),
        canBuy ? walletApi.cashAppStatus().catch(() => null) : Promise.resolve(null),
        canBuy ? walletApi.paymentMethods().catch(() => null) : Promise.resolve(null),
      ]);
      setBalance(summary.balanceCents);
      setBonus(summary.bonusCents);
      setRefundable(summary.refundableCents);
      setEarnings(summary.earningsCents);
      setHistory(summary.history);
      setOffer(summary.bonusOffer);
      setStatus(cash);
      setCards(summary.savedCards.length ? summary.savedCards : (methods?.methods ?? []));
      setPayMethods(buyerPayMethods(summary.paymentMethods ?? paymentMethodsFrom(cash)));
      await refreshProfile();
    } catch (e: any) {
      setError(e?.message ?? 'Could not load wallet.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canBuy, refreshProfile]);

  useFocusEffect(useCallback(() => {
    load();
    return () => { setRetryNote(null); };
  }, [load]));

  async function deposit(amountCents: number) {
    if (amountCents < 2000) { nabbitAlert('Minimum deposit', 'The minimum deposit is $20.'); return; }
    if (amountCents > 2_000_000) { nabbitAlert('Maximum deposit', 'The maximum single deposit is $20,000.'); return; }
    if (status && !status.allowed) {
      nabbitAlert('Deposit unavailable', 'Deposits are not available on this account yet. Please try again later.');
      return;
    }
    if (status?.perDepositCapCents && amountCents > status.perDepositCapCents) {
      nabbitAlert('Deposit limit', `The most you can deposit right now is ${money(status.perDepositCapCents)}.`);
      return;
    }
    setBusy(amountCents);
    setError(null);
    setDepositPending(false);
    setRetryNote(null);
    try {
      const apiMethod = method === 'card' ? cardDepositMethod() : method;
      const intent = await walletApi.depositIntent(amountCents, apiMethod);
      if (!(await ensureStripe(intent.publishableKey))) {
        setRetryNote(STRIPE_UNAVAILABLE_MESSAGE);
        return;
      }
      const balanceBefore = balance;

      if (method === 'cashapp') {
        const { error: cashErr } = await confirmPayment(intent.clientSecret, { paymentMethodType: 'CashApp' });
        if (cashErr) {
          // The SDK error is not authoritative after the Cash App redirect.
          setDepositPending(true);
          const verdict = await verifyCashAppAfterSdkError(retrievePaymentIntent, intent.clientSecret);
          let creditedAfterError = false;
          if (verdict !== 'succeeded' && verdict !== 'processing') {
            for (let i = 0; i < 4 && !creditedAfterError; i++) {
              const summary = await walletApi.summary().catch(() => null);
              if (summary && summary.balanceCents > balanceBefore) { creditedAfterError = true; break; }
              await new Promise((resolve) => setTimeout(resolve, 800));
            }
          }
          if (!(creditedAfterError || verdict === 'succeeded' || verdict === 'processing')) {
            if (cashAppSdkErrorStillPending(verdict, cashErr)) {
              setRetryNote('Still confirming your Cash App payment. If you approved it, your balance will update shortly. Do not pay again.');
              let settled = false;
              let failed = false;
              for (let i = 0; i < 16 && !settled && !failed; i++) {
                try {
                  const { paymentIntent } = await retrievePaymentIntent(intent.clientSecret);
                  const piStatus = paymentIntent?.status;
                  if (piStatus === 'Succeeded' || piStatus === 'Processing') { settled = true; break; }
                  if (piStatus === 'Canceled' || piStatus === 'RequiresPaymentMethod') { failed = true; break; }
                  const summary = await walletApi.summary().catch(() => null);
                  if (summary && summary.balanceCents > balanceBefore) { settled = true; break; }
                } catch { /* keep checking */ }
                await new Promise((resolve) => setTimeout(resolve, 1000));
              }
              if (failed) {
                setDepositPending(false);
                reportPaymentSheetError(cashErr, 'cashapp', 'Wallet', amountCents);
                setRetryNote(`${cashAppFailureMessage(cashErr)} Try again or choose another method.`);
                return;
              }
              if (!settled) {
                const summary = await walletApi.summary().catch(() => null);
                if (summary && summary.balanceCents > balanceBefore) settled = true;
              }
              if (!settled) {
                await load();
                setDepositPending(false);
                setRetryNote('Still confirming your Cash App payment. If you approved it, your balance will update shortly. Do not pay again.');
                return;
              }
            } else {
              setDepositPending(false);
              reportPaymentSheetError(cashErr, 'cashapp', 'Wallet', amountCents);
              setRetryNote(`${cashAppFailureMessage(cashErr)} Try again or choose another method.`);
              return;
            }
          }
        }
        setDepositPending(true);
        const outcome = await waitForPaymentIntent(retrievePaymentIntent, intent.clientSecret);
        if (outcome === 'canceled' || outcome === 'failed') {
          const summary = await walletApi.summary().catch(() => null);
          if (!(summary && summary.balanceCents > balanceBefore)) {
            setDepositPending(false);
            setRetryNote('Cash App payment was not completed. Try again or choose another method.');
            return;
          }
        }
        let credited = false;
        for (let i = 0; i < 12; i++) {
          const summary = await walletApi.summary().catch(() => null);
          if (summary && summary.balanceCents > balanceBefore) { credited = true; break; }
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        await load();
        setDepositPending(false);
        nabbitAlert(
          credited ? 'Deposit received' : 'Deposit pending',
          credited
            ? 'Funds are being added to your wallet.'
            : 'Cash App approved the payment. Your balance will update in a moment.',
        );
        return;
      }

      const { error: initErr } = await initPaymentSheet({
        ...walletPaySheetOptions('payment'),
        paymentIntentClientSecret: intent.clientSecret,
        ...paymentSheetCustomer(intent),
        allowsDelayedPaymentMethods: false,
        applePay: method === 'card' && Platform.OS === 'ios' ? { merchantCountryCode: 'US' } : undefined,
        googlePay: method === 'card' && Platform.OS === 'android' ? { merchantCountryCode: 'US', testEnv: __DEV__ } : undefined,
      });
      if (initErr) {
        reportPaymentSheetError(initErr, 'payment_sheet_init', 'Wallet', amountCents);
        nabbitAlert('Payment error', initErr.message ?? 'Could not start the deposit.');
        return;
      }
      const { error: payErr } = await presentPaymentSheet();
      if (payErr) {
        reportPaymentSheetError(payErr, method === 'card' ? (Platform.OS === 'ios' ? 'apple_pay' : 'google_pay') : method, 'Wallet', amountCents);
        setRetryNote(payErr.code === 'Canceled'
          ? 'Payment canceled. Try again or choose another method.'
          : 'Payment not completed. Try again or choose another method.');
        return;
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await load();
      nabbitAlert('Deposit received', 'Funds are being added to your wallet.');
    } catch (e: any) {
      reportClientEvent({ errorCode: errorCodeOf(e, 'top_up_failed'), step: 'top_up', screen: 'Wallet', amountCents });
      if (routeIfPhoneUnverified(e)) {
        setRetryNote(null);
        return;
      }
      setRetryNote('Deposit failed. Try again or choose another method.');
    } finally {
      setBusy(null);
      setDepositPending(false);
    }
  }

  function refundDestination(): string {
    const card = cards.find((c) => c.isDefault) ?? cards[0];
    if (card?.last4) return `${(card.brand ?? 'card').toUpperCase()} ending in ${card.last4}`;
    return 'the original payment method';
  }

  async function refund() {
    if (refundable <= 0) {
      nabbitAlert('Nothing to refund', 'Your wallet has no refundable balance right now.');
      return;
    }
    nabbitAlert(
      'Refund unused balance',
      `Refund ${money(refundable)} back to ${refundDestination()}? Bonus credits stay in your wallet and cannot be refunded.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => reportClientEvent({ errorCode: 'canceled', step: 'refund', screen: 'Wallet', amountCents: refundable, outcome: 'canceled' }) },
        {
          text: 'Refund',
          onPress: async () => {
            setBusy('refund');
            try {
              const res = await walletApi.refund();
              await load();
              nabbitAlert('Refund started', res.refundedCents ? `${money(res.refundedCents)} is on the way back.` : 'Your refund is being processed.');
            } catch (e: any) {
              reportClientEvent({ errorCode: errorCodeOf(e, 'refund_failed'), step: 'refund', screen: 'Wallet', amountCents: refundable });
              nabbitAlert('Could not refund', friendlyMessage(e, 'Your wallet has no refundable balance right now.'));
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  }

  async function repay() {
    setBusy('repay');
    try {
      const res = await walletApi.repayChargeback();
      if (res.clientSecret) {
        if (!(await ensureStripe(res.publishableKey))) {
          throw new Error(STRIPE_UNAVAILABLE_MESSAGE);
        }
        const { error: initErr } = await initPaymentSheet({
          ...walletPaySheetOptions('payment'),
          paymentIntentClientSecret: res.clientSecret,
        });
        if (initErr) {
          reportPaymentSheetError(initErr, 'payment_sheet_init', 'Wallet');
          throw new Error(initErr.message);
        }
        const { error: payErr } = await presentPaymentSheet();
        if (payErr) {
          reportPaymentSheetError(payErr, 'payment_sheet', 'Wallet');
          if (payErr.code !== 'Canceled') throw new Error(payErr.message);
        }
        await load();
      } else {
        nabbitAlert('Repayment', 'Open Wallet again after the backend enables in-app repayment for this charge.');
      }
    } catch (e: any) {
      reportClientEvent({ errorCode: errorCodeOf(e, 'repay_failed'), step: 'payment', screen: 'Wallet' });
      nabbitAlert('Could not start repayment', e?.message ?? 'Please try again.');
    } finally {
      setBusy(null);
    }
  }

  if (!canBuy && !canSell) {
    return (
      <ScreenShell title="Wallet" scrollable>
        <RoleEnableCard missing="buyer" />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      title="Wallet"
      subtitle="Balance, deposits, and payouts"
      onRefresh={() => { setRefreshing(true); load(); }}
      refreshing={refreshing}
    >
      {loading ? <SkeletonList /> : (
        <>
          {error ? <Text style={{ color: Colors.danger }}>{error}</Text> : null}

          <FreeLeadCard />

          <View style={[styles.hero, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }]}>
            {canBuy && (
              <>
                <Text style={{ color: Colors.muted, fontSize: FontSize.xs, fontWeight: '700' }}>AVAILABLE BALANCE</Text>
                <Text style={{ color: Colors.foreground, fontSize: FontSize.hero, fontWeight: '800' }}>{money(balance)}</Text>
                {bonus > 0 ? (
                  <Text style={{ color: Colors.muted, fontSize: FontSize.sm }}>
                    of which {money(bonus)} is bonus, leads only, non-refundable
                  </Text>
                ) : null}
              </>
            )}
            {canSell && (
              <Text style={{ color: Colors.text, fontSize: FontSize.sm, marginTop: Spacing.sm }}>
                Seller earnings {money(earnings)}
              </Text>
            )}
          </View>

          {canBuy && offer ? (
            <View style={[styles.banner, { backgroundColor: 'rgba(59,130,246,0.14)', borderColor: Colors.orange }]}>
              <Text style={{ color: Colors.foreground, fontWeight: '800' }}>{offer.title || 'Deposit and get a bonus'}</Text>
              <Text style={{ color: Colors.text, fontSize: FontSize.sm, marginTop: 4 }}>
                {offer.body ?? `Add funds and get ${money(offer.bonusCents)} extra.`}
              </Text>
            </View>
          ) : null}

          {canBuy && (status?.owedCents ?? 0) > 0 && (
            <View style={[styles.banner, { borderColor: '#f59e0b' }]}>
              <Text style={{ color: Colors.foreground, fontWeight: '700' }}>
                A deposit was reversed. Repay {money(status!.owedCents)} to keep buying.
              </Text>
              <Button label={busy === 'repay' ? 'Opening…' : 'Repay now'} onPress={repay} loading={busy === 'repay'} />
            </View>
          )}

          {canBuy && (
            <TourTarget id="wallet-deposit">
            <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.border2 }]}>
              <Text style={[styles.h, { color: Colors.foreground }]}>Deposit</Text>
              <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                {([
                  ['card', Platform.OS === 'ios' ? 'Apple Pay / Card' : 'Google Pay / Card'],
                  ['cashapp', 'Cash App'],
                ] as const).filter(([key]) => key === 'card' ? payMethods.includes('card') || payMethods.includes('applepay') || payMethods.includes('googlepay') : payMethods.includes('cashapp')).map(([key, label]) => (
                  <TouchableOpacity
                    key={key}
                    onPress={() => { setMethod(key); setRetryNote(null); }}
                    style={[styles.method, { borderColor: method === key ? Colors.orange : Colors.border2, backgroundColor: method === key ? Colors.glowBg : Colors.panel2 }]}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                  >
                    <Text style={{ color: method === key ? Colors.orange : Colors.muted, fontSize: FontSize.xs, fontWeight: '700', textAlign: 'center' }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>
                {method === 'cashapp' ? 'Approve in Cash App Pay.' : 'Pay instantly with Apple Pay, Google Pay, or a card.'}
              </Text>
              {depositPending ? (
                <Text style={{ color: Colors.foreground, fontSize: FontSize.sm, fontWeight: '700' }}>Confirming your deposit…</Text>
              ) : null}
              {retryNote && !depositPending ? (
                <Text style={{ color: Colors.foreground, fontSize: FontSize.sm, fontWeight: '700' }}>{retryNote}</Text>
              ) : null}
              <View style={styles.amountRow}>
                {[2500, 5000, 10000, 20000].map((cents) => (
                  <TouchableOpacity
                    key={cents}
                    onPress={() => deposit(cents)}
                    disabled={busy !== null}
                    style={[styles.amount, { borderColor: Colors.orange }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Deposit ${money(cents)}`}
                  >
                    {busy === cents ? <ActivityIndicator color={Colors.orange} /> : (
                      <Text style={{ color: Colors.orange, fontWeight: '800' }}>{money(cents)}</Text>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                <TextInput
                  value={custom}
                  onChangeText={setCustom}
                  placeholder="Custom amount"
                  placeholderTextColor={Colors.placeholder}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Custom deposit amount"
                  style={[styles.input, { color: Colors.foreground, borderColor: Colors.border2, backgroundColor: Colors.panel2 }]}
                />
                <Button
                  label="Deposit"
                  onPress={() => {
                    const dollars = parseFloat(custom.replace(/[^0-9.]/g, ''));
                    if (!isFinite(dollars)) { nabbitAlert('Enter an amount'); return; }
                    setCustom('');
                    deposit(Math.round(dollars * 100));
                  }}
                />
              </View>
            </View>
            </TourTarget>
          )}

          {canBuy && (
            <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.border2 }]}>
              <Text style={[styles.h, { color: Colors.foreground }]}>Saved cards</Text>
              {cards.length === 0 ? (
                <Text style={{ color: Colors.muted, fontSize: FontSize.sm }}>No saved cards yet. Add one for faster checkout.</Text>
              ) : cards.map((c) => (
                <Text key={c.id} style={{ color: Colors.foreground, fontSize: FontSize.sm }}>
                  {(c.brand ?? 'Card').toUpperCase()} ···· {c.last4 ?? '••••'}
                </Text>
              ))}
              <Button label="Manage saved cards" variant="secondary" onPress={() => navigation.navigate('SavedCards')} fullWidth />
            </View>
          )}

          {canBuy && (
            <>
              <Button
                label={busy === 'refund' ? 'Refunding…' : 'Withdraw / refund unused balance'}
                variant="secondary"
                onPress={refund}
                loading={busy === 'refund'}
                disabled={refundable <= 0}
                fullWidth
              />
              {refundable <= 0 ? (
                <Text style={{ color: Colors.muted, fontSize: FontSize.xs, textAlign: 'center' }}>
                  Your wallet has no refundable balance right now.
                </Text>
              ) : (
                <Text style={{ color: Colors.muted, fontSize: FontSize.xs, textAlign: 'center' }}>
                  Refundable now: {money(refundable)} to {refundDestination()}
                </Text>
              )}
            </>
          )}

          {canSell && (
            <Button label="Seller payouts" onPress={() => navigation.navigate('Payout')} fullWidth />
          )}

          <Text style={[styles.h, { color: Colors.foreground }]}>History</Text>
          {history.length === 0 ? (
            <EmptyState
              emoji="💳"
              title="No wallet activity yet"
              body="Deposits, lead purchases, bonuses, and refunds will show up here."
            />
          ) : history.map((item) => (
            <View key={item.id} style={[styles.hist, { borderColor: Colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: Colors.foreground, fontWeight: '600' }}>{item.label}</Text>
                <Text style={{ color: Colors.muted, fontSize: FontSize.xs }}>{new Date(item.createdAt).toLocaleString()}</Text>
              </View>
              <Text style={{ color: item.amountCents >= 0 ? Colors.good : Colors.foreground, fontWeight: '700' }}>
                {formatSignedMoney(item.amountCents)}
              </Text>
            </View>
          ))}
        </>
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  hero: { borderWidth: 1, borderRadius: Radius.xl, padding: Spacing.lg, gap: 4 },
  banner: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm },
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm },
  h: { fontSize: FontSize.md, fontWeight: '800' },
  method: { flex: 1, borderWidth: 1, borderRadius: Radius.md, paddingVertical: 10, paddingHorizontal: 4 },
  amountRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  amount: { width: '47%', borderWidth: 1, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10 },
  hist: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.sm },
});
