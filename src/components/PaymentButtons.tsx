import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Platform, ActivityIndicator } from 'react-native';
import { PlatformPay, PlatformPayButton, isPlatformPaySupported } from '@stripe/stripe-react-native';
import { ensureStripe, googlePayTestEnv } from '@/lib/stripePay';
import {
  GOOGLE_PAY_BUTTON_HEIGHT,
  GOOGLE_PAY_CLEAR_SPACE,
  googlePayButtonTone,
} from '@/lib/googlePayButton';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Radius, Spacing } from '@/theme';

export function PaymentButtons({
  disabled,
  busy,
  showCashApp,
  showWallet = true,
  showCard = true,
  walletLabel,
  onWalletPay,
  onCashApp,
  onCard,
}: {
  disabled?: boolean;
  busy?: boolean;
  showCashApp?: boolean;
  showWallet?: boolean;
  showCard?: boolean;
  walletLabel: 'topup' | 'buy';
  onWalletPay: () => void;
  onCashApp?: () => void;
  onCard: () => void;
}) {
  const { mode } = useTheme();
  const [walletReady, setWalletReady] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      // Android Google Pay calls PaymentConfiguration.getInstance(). If Stripe
      // was never initialized (blank publishable key), that throws a fatal
      // IllegalStateException. Initialize first; hide the wallet button if we cannot.
      const ready = await ensureStripe();
      if (!ready) {
        if (alive) setWalletReady(false);
        return;
      }
      try {
        const ok = await isPlatformPaySupported(
          Platform.OS === 'android' ? { googlePay: { testEnv: googlePayTestEnv() } } : undefined,
        );
        if (alive) setWalletReady(!!ok);
      } catch {
        if (alive) setWalletReady(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const blocked = !!disabled || !!busy;
  const androidGooglePay = Platform.OS === 'android';
  const walletAppearance = androidGooglePay && googlePayButtonTone(mode) === 'white'
    ? PlatformPay.ButtonStyle.White
    : PlatformPay.ButtonStyle.Black;
  const walletType = Platform.OS === 'ios'
    ? (walletLabel === 'topup' ? PlatformPay.ButtonType.TopUp : PlatformPay.ButtonType.Buy)
    : (walletLabel === 'buy' ? PlatformPay.ButtonType.Buy : PlatformPay.ButtonType.Pay);

  return (
    <View style={{ gap: Spacing.sm }}>
      {busy ? <ActivityIndicator color={Colors.accent} /> : null}
      {showWallet && walletReady ? (
        <View
          style={{
            width: '100%',
            paddingVertical: GOOGLE_PAY_CLEAR_SPACE,
          }}
        >
          <PlatformPayButton
            onPress={onWalletPay}
            disabled={blocked}
            type={walletType}
            appearance={walletAppearance}
            style={{ width: '100%', height: GOOGLE_PAY_BUTTON_HEIGHT }}
          />
        </View>
      ) : null}
      {showCashApp && onCashApp ? (
        <TouchableOpacity
          onPress={onCashApp}
          disabled={blocked}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Cash App Pay"
          style={{
            height: GOOGLE_PAY_BUTTON_HEIGHT,
            borderRadius: Radius.md,
            backgroundColor: '#00D64F',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: 8,
            opacity: blocked ? 0.5 : 1,
          }}
        >
          <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: '#00D64F', borderWidth: 1.5, borderColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 15, marginTop: -1 }}>$</Text>
          </View>
          <Text style={{ color: '#000', fontWeight: '800', fontSize: FontSize.md }}>Cash App Pay</Text>
        </TouchableOpacity>
      ) : null}
      {showCard ? (
      <TouchableOpacity
        onPress={onCard}
        disabled={blocked}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Pay with card"
        style={{
          height: GOOGLE_PAY_BUTTON_HEIGHT,
          borderRadius: Radius.md,
          borderWidth: 1,
          borderColor: Colors.border2,
          backgroundColor: Colors.panel2,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: blocked ? 0.5 : 1,
        }}
      >
        <Text style={{ color: Colors.foreground, fontWeight: '800', fontSize: FontSize.md }}>Pay with card</Text>
      </TouchableOpacity>
      ) : null}
    </View>
  );
}
