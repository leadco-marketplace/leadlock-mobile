import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, ScrollView, TextInput, Keyboard, ActivityIndicator, AppState, Platform } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { profileApi, phoneVerifyApi, walletApi, accountApi } from '@/lib/api';
import { openTour } from '@/lib/tour';
import { canShowRateRow, requestNativeReview } from '@/lib/rateApp';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { Colors, FontSize, Spacing, Radius, Shadow } from '@/theme';
import Constants from 'expo-constants';
import * as Sentry from '@sentry/react-native';
import { supabase } from '@/lib/supabase';
import { useStripe, initStripe } from '@stripe/stripe-react-native';
import { nabbitAlert } from '@/components/NabbitModal';
import { TopUpSheet } from '@/components/TopUpSheet';
import { preferencesApi } from '@/lib/api';
import { walletApi as walletSummaryApi } from '@/api/wallet';
import { formatMoney } from '@/lib/money';
import { LinearGradient } from 'expo-linear-gradient';
import { errorCodeOf, reportClientEvent, reportPaymentSheetError } from '@/lib/clientEvents';

const WEB_APP = (Constants.expoConfig?.extra?.apiBaseUrl as string) ?? 'https://www.nabbitmarketplace.com';

type PhoneStep = 'idle' | 'entering' | 'sending' | 'verifying' | 'done';

export function AccountScreen() {
  const { profile, signOut, signInAsGuest: _signInAsGuest, isGuest, refreshProfile, dual, effectiveRole, setActiveRole } = useAuth();
  const { mode: themeMode, setMode: setThemeMode } = useTheme();
  const { initPaymentSheet, presentPaymentSheet, confirmPayment, retrievePaymentIntent } = useStripe();
  const navigation = useNavigation<any>();
  // Route by effectiveRole (the value AppNavigator uses to mount Buyer vs Provider),
  // NOT profile.role. For a DUAL account, profile.role can be 'provider' while the
  // account is on the BUYER side — the old profile.role check then tried to reach
  // 'SubmissionsTab' (which only exists in the provider tree), so it silently
  // no-op'd → "Help & Support doesn't open on the buyer side". effectiveRole always
  // matches whichever navigator is actually mounted.
  function openAnnouncements() {
    navigation.navigate('Announcements');
  }
  function openHelpSupport() {
    navigation.navigate('HelpSupport');
  }
  const [saving,        setSaving]        = useState(false);
  const [deleting,      setDeleting]      = useState(false);
  const [addingSide,    setAddingSide]    = useState(false);
  const [sideAdded,     setSideAdded]     = useState(false);
  const [buyingCredits, setBuyingCredits] = useState<number | null>(null); // amountCents in flight
  const [customAmount,  setCustomAmount]  = useState(''); // free-entry deposit amount (dollars)

  // ── Cash App deposit trust ladder state ────────────────────────────────────
  const [cashAppAllowed,  setCashAppAllowed]  = useState(false);
  const [cashAppMaxCents, setCashAppMaxCents] = useState(0);
  const [owedCents,       setOwedCents]       = useState(0);
  const [depositMethod,   setDepositMethod]   = useState<'googlepay' | 'cashapp' | 'bank'>('googlepay');
  const [repaying,        setRepaying]        = useState(false);
  const [topUpOpen,       setTopUpOpen]       = useState(false);
  const [bonusCents,      setBonusCents]      = useState(0);
  const [balanceCents,    setBalanceCents]    = useState<number | null>(null);
  const [alertsReady,     setAlertsReady]     = useState(true);

  async function loadCashAppStatus() {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) return;
      const res = await fetch(`${WEB_APP}/api/wallet/cashapp-status?_t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const body = await res.json();
      setCashAppAllowed(!!body.allowed);
      setCashAppMaxCents(Number(body.perDepositCapCents) || 0);
      setOwedCents(Number(body.owedCents) || 0);
      if (!body.allowed) setDepositMethod('bank');
    } catch { /* non-fatal — Card / Google Pay stays the default until status loads */ }
  }

  // Keep the wallet balance current: refresh when this screen gains focus and
  // whenever the app returns to the foreground (e.g. back from the Stripe
  // deposit checkout). Fixes the balance not updating right after a deposit.
  useFocusEffect(
    React.useCallback(() => {
      refreshProfile();
      loadCashAppStatus();
      walletSummaryApi.summary().then((s) => {
        setBalanceCents(s.balanceCents);
        setBonusCents(s.bonusCents);
      }).catch(() => {
        setBalanceCents(null);
        setBonusCents(0);
      });
      preferencesApi.get().then((prefs) => {
        const ready = (prefs ?? []).some((p) => !!p.service_category && ((p.area_ids?.length ?? 0) > 0 || (p.state_codes?.length ?? 0) > 0));
        setAlertsReady(ready);
      }).catch(() => setAlertsReady(true));
    }, [])
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') { refreshProfile(); loadCashAppStatus(); }
    });
    return () => sub.remove();
  }, []);

  // ── Phone verification state ──────────────────────────────────────────────
  const [phoneStep,    setPhoneStep]    = useState<PhoneStep>('idle');
  const [phoneInput,   setPhoneInput]   = useState('');
  const [codeInput,    setCodeInput]    = useState('');
  const [phoneError,   setPhoneError]   = useState<string | null>(null);
  const [pendingPhone, setPendingPhone] = useState<string | null>(null);

  // ── Notification toggle ───────────────────────────────────────────────────
  async function toggleNotif(key: 'notify_email' | 'notify_sms' | 'notify_push', val: boolean) {
    if (!profile) return;
    setSaving(true);
    try {
      await profileApi.update({ [key]: val });
      await refreshProfile();
    } catch (e: any) {
      nabbitAlert('Error', e.message);
    } finally {
      setSaving(false);
    }
  }

  // ── Phone: send verification code ────────────────────────────────────────
  async function handleSendCode() {
    if (!phoneInput.trim()) { setPhoneError('Enter a phone number'); return; }
    setPhoneError(null);
    setPhoneStep('sending');
    try {
      const { phone } = await phoneVerifyApi.sendCode(phoneInput.trim());
      setPendingPhone(phone);
      setCodeInput('');
      setPhoneStep('verifying');
    } catch (e: any) {
      setPhoneError(e.message ?? 'Could not send code');
      setPhoneStep('entering');
    }
  }

  // ── Phone: verify code ────────────────────────────────────────────────────
  async function handleVerifyCode() {
    if (!codeInput.trim()) { setPhoneError('Enter the 6-digit code'); return; }
    setPhoneError(null);
    setPhoneStep('sending');
    try {
      await phoneVerifyApi.verifyCode(codeInput.trim());
      await refreshProfile();
      setPhoneStep('done');
      setTimeout(() => setPhoneStep('idle'), 2000);
    } catch (e: any) {
      setPhoneError(e.message ?? 'Incorrect code');
      setPhoneStep('verifying');
    }
  }

  // ── Add funds — NATIVE Stripe PaymentSheet (card / Google Pay, Cash App, ACH)
  // Fetches a PaymentIntent client secret from /api/wallet/deposit-intent and
  // presents Stripe's in-app sheet instead of opening a browser Checkout:
  //   • Card / Google Pay → PaymentIntent payment_method_types ['card'];
  //     PaymentSheet shows card entry and, when googlePay is set, Google Pay.
  //   • Cash App → app-to-app handoff to the Cash App app, back into ours.
  //   • Bank     → native us_bank_account bank-connect sheet (ACH).
  // The Stripe webhook credits the wallet on payment_intent.succeeded (card /
  // Google Pay / Cash App ~instant; ACH settles in 1–4 business days). Server
  // enforces the instant-funding earned-trust caps — the on-device check below
  // is just instant feedback.
  async function handleAddCredits(amountCents: number) {
    const method: 'googlepay' | 'cashapp' | 'bank' = cashAppAllowed ? depositMethod : 'bank';
    // Card / Google Pay + Cash App share the same instant-funding per-deposit cap.
    if ((method === 'cashapp' || method === 'googlepay') && cashAppMaxCents > 0 && amountCents > cashAppMaxCents) {
      nabbitAlert(
        method === 'googlepay' ? 'Card / Google Pay Limit' : 'Cash App Limit',
        `The most you can deposit instantly right now is $${(cashAppMaxCents / 100).toFixed(2)}. Use your bank for a larger amount.`,
      );
      return;
    }
    setBuyingCredits(amountCents);
    try {
      const { clientSecret, publishableKey } = await walletApi.depositIntent(amountCents, method);

      // StripeProvider ships with a blank key, so initialize with the key the
      // server returned (auto-matches test vs live) before presenting the sheet.
      if (publishableKey) {
        try {
          await initStripe({
            publishableKey,
            merchantIdentifier: (Constants.expoConfig?.extra?.stripeMerchantId as string) ?? 'merchant.com.leadco.marketplace',
          });
        } catch { /* provider already initialized — fine */ }
      }

      // returnURL is REQUIRED for the Cash App app-to-app redirect back into our
      // app; scheme is registered in app config (leadco / leadcotest).
      if (method === 'cashapp') {
        const { error: cashErr } = await confirmPayment(clientSecret, { paymentMethodType: 'CashApp' });
        if (cashErr) {
          reportPaymentSheetError(cashErr, 'cashapp', 'Account', amountCents);
          nabbitAlert('Cash App payment not completed', cashErr.code === 'Canceled'
            ? 'Cash App payment was canceled. Your wallet was not changed.'
            : 'Cash App payment was not completed. Your wallet was not changed.');
          return;
        }
        for (let i = 0; i < 12; i++) {
          const settled = await retrievePaymentIntent(clientSecret);
          const status = settled.paymentIntent?.status;
          if (status === 'Succeeded' || status === 'Processing') break;
          if (status === 'RequiresPaymentMethod' || status === 'Canceled') {
            nabbitAlert('Cash App payment not completed', 'Cash App payment was not completed. Your wallet was not changed.');
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        await refreshProfile();
        await loadCashAppStatus();
        nabbitAlert('Deposit received', "We're adding the funds to your balance now.");
        return;
      }

      const scheme = (Constants.expoConfig?.scheme as string) ?? 'leadco';
      const { error: initErr } = await initPaymentSheet({
        merchantDisplayName: 'Nabbit Marketplace',
        paymentIntentClientSecret: clientSecret,
        returnURL: `${scheme}://stripe-redirect`,
        // REQUIRED for ACH (us_bank_account) — funds settle after the sheet closes.
        allowsDelayedPaymentMethods: true,
        // Android: Google Pay + card entry. stripe-react-native 0.50.3 expects
        // GooglePayParams { merchantCountryCode, testEnv? }. Card collection
        // comes from the PaymentIntent (method 'googlepay' → ['card']); this
        // flag only adds the Google Pay wallet button on top of card entry.
        applePay: undefined,
        googlePay: method === 'googlepay'
          ? { merchantCountryCode: 'US', testEnv: __DEV__ }
          : undefined,
      });
      if (initErr) {
        reportPaymentSheetError(initErr, 'payment_sheet_init', 'Account', amountCents);
        nabbitAlert('Payment error', initErr.message ?? 'Could not start the deposit.');
        return;
      }

      const { error: payErr } = await presentPaymentSheet();
      if (payErr) {
        reportPaymentSheetError(payErr, method === 'googlepay' ? (Platform.OS === 'ios' ? 'apple_pay' : 'google_pay') : method, 'Account', amountCents);
        // Cancelling the sheet is not an error we surface loudly.
        if (payErr.code !== 'Canceled') {
          nabbitAlert('Payment not completed', payErr.message ?? 'Please try again.');
        }
        return;
      }

      // Payment authorized. The webhook credits the wallet once it settles.
      await refreshProfile();
      await loadCashAppStatus();
      if (method === 'bank') {
        nabbitAlert(
          '✅ Bank transfer started',
          'Your deposit is on its way. Bank transfers (ACH) take 1–4 business days to clear — your balance updates automatically once it settles.',
        );
      } else {
        nabbitAlert('✅ Deposit received', "We're adding the funds to your balance now.");
      }
    } catch (e: any) {
      reportClientEvent({ errorCode: errorCodeOf(e, 'top_up_failed'), step: 'top_up', screen: 'Account', amountCents });
      nabbitAlert('Error', e.message ?? 'Network error. Please try again.');
    } finally {
      setBuyingCredits(null);
    }
  }

  // ── Repay a reversed Cash App deposit ──────────────────────────────────────
  async function handleRepayChargeback() {
    setRepaying(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) { nabbitAlert('Error', 'Please sign in again.'); return; }
      navigation.navigate('Wallet');
    } catch (e: any) {
      nabbitAlert('Error', e.message ?? 'Network error. Please try again.');
    } finally {
      setRepaying(false);
    }
  }

  // Custom amount → same deposit flow as the preset buttons. Server enforces
  // the $20–$20,000 range too; this is just instant on-device feedback.
  function handleCustomDeposit() {
    const dollars = parseFloat(customAmount.replace(/[^0-9.]/g, ''));
    if (!isFinite(dollars) || dollars <= 0) {
      nabbitAlert('Enter An Amount', 'Type the amount you want to deposit, e.g. 555.');
      return;
    }
    if (dollars < 20)     { nabbitAlert('Minimum Deposit', 'The minimum deposit is $20.'); return; }
    if (dollars > 20000)  { nabbitAlert('Maximum Deposit', 'The maximum single deposit is $20,000.'); return; }
    const cents = Math.round(dollars * 100);
    setCustomAmount('');
    handleAddCredits(cents);
  }

  // ── Add the other side (single-role → dual) ───────────────────────────────
  async function handleAddOtherSide(missing: 'buyer' | 'provider') {
    if (addingSide) return;
    setAddingSide(true);
    try {
      await accountApi.enableRole(missing);
      setSideAdded(true);
      await refreshProfile();
    } catch (e: any) {
      nabbitAlert('Something went wrong', e?.message ?? 'Could not add the other side. Please try again.');
    } finally {
      setAddingSide(false);
    }
  }

  // ── Switch side (dual accounts) ───────────────────────────────────────────
  // Flips the active side in-session (no logout). AppNavigator watches
  // effectiveRole and re-renders into the chosen side; data stays fully isolated.
  const [switching, setSwitching] = useState(false);
  async function handleSwitchSide() {
    if (switching || (effectiveRole !== 'buyer' && effectiveRole !== 'provider')) return;
    const target = effectiveRole === 'buyer' ? 'provider' : 'buyer';
    setSwitching(true);
    try { await setActiveRole(target); } finally { setSwitching(false); }
  }

  // ── Sign out ──────────────────────────────────────────────────────────────
  async function handleSignOut() {
    nabbitAlert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: signOut },
    ]);
  }

  // ── Delete account ────────────────────────────────────────────────────────
  function handleDeleteAccount() {
    nabbitAlert(
      'Delete Account',
      'This will permanently delete your account and all your data. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete My Account',
          style: 'destructive',
          onPress: confirmDeleteAccount,
        },
      ]
    );
  }

  async function confirmDeleteAccount() {
    setDeleting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const res = await fetch(`${WEB_APP}/api/user/delete-account`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        const body = await res.json();
        nabbitAlert('Error', body.error ?? 'Could not delete account. Please contact support.');
        return;
      }
      // Sign out locally — server already deleted the auth user
      await signOut();
    } catch (e: any) {
      nabbitAlert('Error', e.message ?? 'Network error. Please try again.');
    } finally {
      setDeleting(false);
    }
  }

  // Open the web Add Funds page ALREADY signed in: mint a single-use handoff
  // token, then open /auth/continue which sets the web session and lands on
  // /add-funds. Falls back to the plain page (web login) if anything fails.
  async function openAddFunds() {
    navigation.navigate('Wallet');
  }

  if (!profile) {
    // Guest or loading state — show a sign-in prompt
    return (
      <ScreenShell title="My Account" scrollable>
        <View style={styles.guestWrap}>
          <Text style={styles.guestIcon}>👤</Text>
          <Text style={styles.guestTitle}>Sign in to access your account</Text>
          <Text style={styles.guestDesc}>
            Create an account or sign in to unlock leads, manage preferences, and track your activity.
          </Text>
          <Button
            label="Sign In / Sign Up"
            onPress={signOut}
            variant="primary"
            fullWidth
          />
        </View>
      </ScreenShell>
    );
  }

  // Gate the buyer-only cards on whether the account
  // CAN BUY at all — NOT on profile.role or effectiveRole. Any buyer-capable
  // account has a wallet it must be able to fund, on either side of a dual
  // account, so these cards show whenever can_buy is true (restores the exact
  // pre-regression behaviour — they showed for a base-role-'buyer' account on
  // both sides). can_buy has no dependency on the active side being resolved, so
  // it never flickers/hides during a cold-start. A pure provider (can_buy false)
  // correctly never sees them.
  const isBuyer = !!profile.can_buy;

  return (
    <ScreenShell title="My Account" scrollable>

      {/* ── Profile card ──────────────────────────────────────── */}
      <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
        <View style={styles.avatarRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{(profile.email?.[0] ?? '?').toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.email, { color: Colors.foreground }]}>{profile.email}</Text>
          </View>
        </View>

        {isBuyer && (
          <View style={{ borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm, gap: 6 }}>
            <View style={[styles.creditsRow, { borderTopWidth: 0, paddingTop: 0 }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.creditsLabel, { color: Colors.muted }]}>Credit balance</Text>
                <Text style={[styles.creditsValue, { color: Colors.accent }]}>
                  {formatMoney(balanceCents ?? profile.credits_cents ?? 0)}
                </Text>
                {bonusCents > 0 ? (
                  <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 2 }}>
                    of which {formatMoney(bonusCents)} is bonus, leads only, non-refundable
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                onPress={() => setTopUpOpen(true)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Top up"
              >
                <LinearGradient
                  colors={['#1d4ed8', '#22d3ee']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 10, shadowColor: '#22d3ee', shadowOpacity: 0.7, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 8 }}
                >
                  <Text style={{ color: '#fff', fontWeight: '800' }}>+ Top up</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {!isGuest && (
          <TouchableOpacity onPress={openAnnouncements}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: Colors.border, paddingVertical: Spacing.md }}>
            <Text style={{ color: Colors.foreground, fontSize: FontSize.md, fontWeight: '600' }}>📣  Announcements</Text>
            <Text style={{ color: Colors.muted, fontSize: FontSize.lg }}>›</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ── Phone number ──────────────────────────────────────── */}
      <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
        <Text style={[styles.sectionTitle, { color: Colors.foreground }]}>📱  Phone Number</Text>

        {phoneStep === 'done' ? (
          <Text style={styles.phoneSuccess}>✅ Phone verified successfully!</Text>
        ) : (
          <>
            <View style={styles.phoneRow}>
              <Text style={[styles.phoneLabel, { color: Colors.muted }]}>Current:</Text>
              <Text style={[styles.phoneValue, { color: Colors.foreground }]}>
                {profile.phone ? profile.phone : <Text style={[styles.muted, { color: Colors.muted }]}>Not set</Text>}
              </Text>
            </View>

            {phoneStep === 'idle' && (
              <TouchableOpacity
                style={styles.changePhoneBtn}
                onPress={() => { setPhoneInput(''); setPhoneError(null); setPhoneStep('entering'); }}
                activeOpacity={0.75}
              >
                <Text style={styles.changePhoneBtnText}>
                  {profile.phone ? 'Change phone number' : 'Add phone number'}
                </Text>
              </TouchableOpacity>
            )}

            {(phoneStep === 'entering' || phoneStep === 'sending') && (
              <>
                <TextInput
                  style={[styles.phoneInput, { backgroundColor: Colors.panel2, borderColor: Colors.border2, color: Colors.foreground }]}
                  placeholder="+1 (555) 000-0000"
                  placeholderTextColor={Colors.muted}
                  value={phoneInput}
                  onChangeText={setPhoneInput}
                  keyboardType="phone-pad"
                  autoFocus
                />
                {phoneError && <Text style={styles.phoneError}>{phoneError}</Text>}
                <View style={styles.phoneActions}>
                  <TouchableOpacity onPress={() => setPhoneStep('idle')} style={styles.cancelLink}>
                    <Text style={styles.cancelLinkText}>Cancel</Text>
                  </TouchableOpacity>
                  <Button
                    variant="primary"
                    loading={phoneStep === 'sending'}
                    onPress={handleSendCode}
                    label="Send Code"
                  />
                </View>
              </>
            )}

            {(phoneStep === 'verifying' || phoneStep === 'sending') && pendingPhone && (
              <>
                <Text style={styles.codeSentText}>
                  Code sent to {pendingPhone}. Check your messages.
                </Text>
                <TextInput
                  style={[styles.phoneInput, { backgroundColor: Colors.panel2, borderColor: Colors.border2, color: Colors.foreground }]}
                  placeholder="6-digit code"
                  placeholderTextColor={Colors.muted}
                  value={codeInput}
                  onChangeText={v => {
                    const digits = v.replace(/\D/g, '').slice(0, 6);
                    setCodeInput(digits);
                    // number-pad has no "done" key — auto-dismiss at 6 digits.
                    if (digits.length === 6) Keyboard.dismiss();
                  }}
                  keyboardType="number-pad"
                  maxLength={6}
                  autoFocus
                />
                {phoneError && <Text style={styles.phoneError}>{phoneError}</Text>}
                <View style={styles.phoneActions}>
                  <TouchableOpacity onPress={() => { setPhoneStep('entering'); setPhoneError(null); }} style={styles.cancelLink}>
                    <Text style={styles.cancelLinkText}>← Re-enter number</Text>
                  </TouchableOpacity>
                  <Button
                    variant="primary"
                    loading={phoneStep === 'sending'}
                    onPress={handleVerifyCode}
                    label="Verify"
                  />
                </View>
              </>
            )}
          </>
        )}
      </View>


      {!isGuest && (
        <TouchableOpacity
          style={[styles.linkCard, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}
          onPress={() => navigation.navigate('CallingPhones')}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Calling phones"
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.linkCardTitle, { color: Colors.foreground }]}>Calling phones</Text>
            <Text style={[styles.linkCardSub, { color: Colors.muted }]}>Calls from these numbers connect directly without a code.</Text>
          </View>
          <Text style={[styles.linkArrow, { color: Colors.muted }]}>›</Text>
        </TouchableOpacity>
      )}

      {/* ── Help & more ───────────────────────────────────────── */}
      {!isGuest && (
        <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
          <TouchableOpacity
            onPress={openHelpSupport}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Spacing.sm + 2 }}
            activeOpacity={0.7}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: Colors.foreground, fontSize: FontSize.md, fontWeight: '600' }}>💬  Help &amp; Support</Text>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 2 }}>Chat with us or report a problem</Text>
            </View>
            <Text style={{ color: Colors.muted, fontSize: FontSize.lg }}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={openTour}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Spacing.sm + 2, borderTopWidth: 1, borderTopColor: Colors.border }}
            activeOpacity={0.7}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: Colors.foreground, fontSize: FontSize.md, fontWeight: '600' }}>🎓  Replay Tutorial</Text>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 2 }}>See the quick walkthrough of how Nabbit works</Text>
            </View>
            <Text style={{ color: Colors.muted, fontSize: FontSize.lg }}>›</Text>
          </TouchableOpacity>

          {canShowRateRow() ? (
          <TouchableOpacity
            onPress={requestNativeReview}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Spacing.sm + 2, borderTopWidth: 1, borderTopColor: Colors.border }}
            activeOpacity={0.7}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: Colors.foreground, fontSize: FontSize.md, fontWeight: '600' }}>⭐  Rate This App</Text>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 2 }}>Enjoying Nabbit? Leave a rating on the {Platform.OS === 'ios' ? 'App Store' : 'Play Store'}</Text>
            </View>
            <Text style={{ color: Colors.muted, fontSize: FontSize.lg }}>›</Text>
          </TouchableOpacity>
          ) : null}
        </View>
      )}

      <TouchableOpacity
        style={[styles.linkCard, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}
        onPress={() => navigation.navigate('AlertSettings')}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Get new leads alerts"
      >
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.linkCardTitle, { color: Colors.foreground }]}>Get new leads alerts</Text>
            {!alertsReady ? (
              <View style={{ backgroundColor: 'rgba(249,115,22,0.16)', borderColor: '#f97316', borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 2 }}>
                <Text style={{ color: '#f97316', fontSize: FontSize.xs, fontWeight: '800' }}>Not set up</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.linkCardSub, { color: Colors.muted }]}>Pick your trades and areas, and how we notify you: push, SMS or email.</Text>
        </View>
        <Text style={[styles.linkArrow, { color: Colors.muted }]}>›</Text>
      </TouchableOpacity>

      {/* ── Add the other side (single-role accounts only) ──────── */}
      {!isGuest && profile && (profile.can_buy ? !profile.can_sell : profile.can_sell) && (() => {
        const missing: 'buyer' | 'provider' = profile.can_buy ? 'provider' : 'buyer';
        const title = missing === 'provider' ? '🧰  Sell leads too' : '🎯  Buy leads too';
        const desc  = missing === 'provider'
          ? 'Add selling to this same account. Use the Sell tab — there is no separate seller login.'
          : 'Add buying to this same account. Use the Buy tab — there is no separate buyer login.';
        return (
          <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
            <Text style={[styles.sectionTitle, { color: Colors.foreground }]}>{title}</Text>
            <Text style={{ fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 19, marginBottom: Spacing.md }}>{desc}</Text>
            {sideAdded ? (
              <View style={{ borderWidth: 1, borderColor: 'rgba(52,211,153,0.35)', backgroundColor: 'rgba(52,211,153,0.12)', borderRadius: Radius.md, padding: Spacing.md }}>
                <Text style={{ fontSize: FontSize.sm, color: '#34d399', lineHeight: 19 }}>
                  ✓ {missing === 'provider' ? 'Selling' : 'Buying'} is enabled on this account. Open the {missing === 'provider' ? 'Sell' : 'Buy'} tab to finish setup.
                </Text>
              </View>
            ) : (
              <Button
                label={addingSide ? 'Adding…' : (missing === 'provider' ? 'Also sell leads' : 'Also buy leads')}
                onPress={() => handleAddOtherSide(missing)}
                loading={addingSide}
                fullWidth
              />
            )}
          </View>
        );
      })()}

      {/* ── Appearance ─────────────────────────────────────────── */}
      <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
        <Text style={[styles.sectionTitle, { color: Colors.foreground }]}>🎨  Appearance</Text>
        <View style={styles.themeRow}>
          {([
            ['dark',        '🌙 Dark'],
            ['inner-light', '🌓 Inner Light'],
            ['light',       '☀️ Light'],
          ] as const).map(([m, label]) => (
            <TouchableOpacity
              key={m}
              style={[styles.themeBtn, { borderColor: Colors.border, backgroundColor: Colors.panel2 }, themeMode === m && styles.themeBtnActive]}
              onPress={() => setThemeMode(m)}
              activeOpacity={0.75}
            >
              <Text style={[styles.themeBtnText, { color: Colors.muted }, themeMode === m && styles.themeBtnTextActive]}>
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* ── Sentry test (TEST app only) — verify mobile errors reach Sentry ── */}
      {__DEV__ && (
        <TouchableOpacity
          onPress={() => {
            Sentry.captureException(new Error('Mobile Sentry test — intentional (Account screen)'));
            nabbitAlert('Sent to Sentry', 'A test error was sent. It should appear in the Sentry issues feed shortly (tagged "staging").');
          }}
          style={{ alignItems: 'center', paddingVertical: Spacing.sm, marginBottom: Spacing.sm }}
        >
          <Text style={{ fontSize: FontSize.xs, color: Colors.muted, textDecorationLine: 'underline' }}>
            🐞 Send a test error to Sentry
          </Text>
        </TouchableOpacity>
      )}

      <TopUpSheet
        visible={topUpOpen}
        onClose={() => setTopUpOpen(false)}
        onDeposited={() => {
          refreshProfile();
          walletSummaryApi.summary().then((s) => {
            setBalanceCents(s.balanceCents);
            setBonusCents(s.bonusCents);
          }).catch(() => {});
        }}
      />

      {/* ── Sign out ────────────────────────────────────────────── */}
      <Button label="Sign Out" onPress={handleSignOut} variant="danger" fullWidth />

      {/* ── Delete account ──────────────────────────────────────── */}
      <TouchableOpacity
        style={styles.deleteAccountBtn}
        onPress={handleDeleteAccount}
        disabled={deleting}
        activeOpacity={0.7}
      >
        <Text style={styles.deleteAccountText}>
          {deleting ? 'Deleting account…' : 'Delete Account'}
        </Text>
      </TouchableOpacity>

      <View style={{ height: Spacing.xxl }} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.panel,
    borderRadius: Radius.xl,
    borderWidth: 2,
    borderColor: Colors.borderOrange,
    padding: Spacing.md,
    gap: Spacing.md,
    marginBottom: Spacing.sm + 4,
    ...Shadow.card,
  },
  linkCard: {
    backgroundColor: Colors.panel,
    borderRadius: Radius.xl,
    borderWidth: 2,
    borderColor: Colors.border2,
    padding: Spacing.md,
    marginBottom: Spacing.sm + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...Shadow.card,
  },
  linkCardTitle: { fontSize: FontSize.base, fontWeight: '600', color: Colors.foreground },
  linkCardSub:   { fontSize: FontSize.xs, color: Colors.muted, marginTop: 3 },
  linkArrow:     { fontSize: 24, color: Colors.muted, lineHeight: 28 },

  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatar: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: 'rgba(129,140,248,0.20)',
    borderWidth: 2, borderColor: Colors.accent,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText:   { fontSize: FontSize.xl, fontWeight: '700', color: Colors.accent },
  email:        { fontSize: FontSize.sm, color: Colors.foreground, fontWeight: '500' },
  rolePill: {
    marginTop: 4, alignSelf: 'flex-start',
    backgroundColor: 'rgba(249,115,22,0.12)',
    borderRadius: Radius.full,
    paddingHorizontal: 10, paddingVertical: 3,
    borderWidth: 1, borderColor: 'rgba(249,115,22,0.28)',
  },
  roleText:      { fontSize: FontSize.xs, color: Colors.orange, fontWeight: '600' },
  creditsRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  creditsLabel:  { fontSize: FontSize.sm, color: Colors.muted },
  creditsValue:  { fontSize: FontSize.md, fontWeight: '700', color: Colors.accent, fontVariant: ['tabular-nums'] },

  sectionTitle: {
    fontSize: FontSize.sm, fontWeight: '700', color: Colors.foreground,
    textTransform: 'uppercase', letterSpacing: 0.5,
  },
  toggleRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toggleLabel:  { fontSize: FontSize.base, color: Colors.text },

  // ── Phone verification ────────────────────────────────────────────────────
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  phoneLabel: { fontSize: FontSize.sm, color: Colors.muted, width: 64 },
  phoneValue: { fontSize: FontSize.sm, color: Colors.foreground, fontWeight: '500', flex: 1 },
  muted: { color: Colors.muted },

  changePhoneBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.accent,
    backgroundColor: 'rgba(129,140,248,0.08)',
  },
  changePhoneBtnText: { fontSize: FontSize.sm, color: Colors.accent, fontWeight: '600' },

  phoneInput: {
    backgroundColor: Colors.panel2,
    borderWidth: 1,
    borderColor: Colors.border2,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: FontSize.base,
    color: Colors.foreground,
  },
  phoneError: { fontSize: FontSize.xs, color: '#f87171', marginTop: -Spacing.xs },
  phoneActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.xs },
  cancelLink: { padding: 4 },
  cancelLinkText: { fontSize: FontSize.sm, color: Colors.muted },
  codeSentText: { fontSize: FontSize.xs, color: Colors.muted, lineHeight: 17 },
  phoneSuccess: { fontSize: FontSize.sm, color: '#4ade80', fontWeight: '600' },

  // ── Guest state ────────────────────────────────────────────────────────────
  guestWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xxl,
  },
  guestIcon:  { fontSize: 56, textAlign: 'center' },
  guestTitle: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.foreground, textAlign: 'center' },
  guestDesc:  { fontSize: FontSize.sm, color: Colors.muted, textAlign: 'center', lineHeight: 20, marginBottom: Spacing.sm },

  // ── Add credits ───────────────────────────────────────────────────────────
  creditCard: {
    backgroundColor: Colors.panel,
    borderRadius: Radius.xl,
    borderWidth: 2,
    borderColor: Colors.borderOrange,
    padding: Spacing.md,
    marginBottom: Spacing.sm + 4,
    ...Shadow.card,
  },
  creditsHint: { fontSize: FontSize.xs, color: Colors.muted, lineHeight: 17 },
  creditRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  creditBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.accent,
    backgroundColor: 'rgba(129,140,248,0.10)',
  },
  creditBtnLoading: {
    opacity: 0.6,
  },
  creditBtnText: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.accent,
    fontVariant: ['tabular-nums'],
  },
  // Custom deposit amount (colors passed inline — theme-safe)
  customAmountWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  customAmountPrefix: {
    fontSize: FontSize.md,
    fontWeight: '700',
    marginRight: 4,
  },
  customAmountInput: {
    flex: 1,
    paddingVertical: 14,
    fontSize: FontSize.md,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },

  // ── Appearance ───────────────────────────────────────────────────────────
  themeRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  themeBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.panel2,
  },
  themeBtnActive: {
    borderColor: Colors.orange,
    backgroundColor: 'rgba(249,115,22,0.12)',
  },
  themeBtnText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Colors.muted,
  },
  themeBtnTextActive: {
    color: Colors.orange,
    fontWeight: '700',
  },

  // ── Delete account ────────────────────────────────────────────────────────
  deleteAccountBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    marginTop: Spacing.xs,
  },
  deleteAccountText: {
    fontSize: FontSize.sm,
    color: '#f87171',
    textDecorationLine: 'underline',
    opacity: 0.75,
  },
});
