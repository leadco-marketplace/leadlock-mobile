import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Platform, ActivityIndicator } from 'react-native';
import { PlatformPay, PlatformPayButton, isPlatformPaySupported } from '@stripe/stripe-react-native';
import { googlePayTestEnv } from '@/lib/stripePay';
import { Colors, FontSize, Radius, Spacing } from '@/theme';

export function PaymentButtons({
  disabled,
  busy,
  showCashApp,
  walletLabel,
  onWalletPay,
  onCashApp,
  onCard,
}: {
  disabled?: boolean;
  busy?: boolean;
  showCashApp?: boolean;
  walletLabel: 'topup' | 'buy';
  onWalletPay: () => void;
  onCashApp?: () => void;
  onCard: () => void;
}) {
  const [walletReady, setWalletReady] = useState(false);

  useEffect(() => {
    let alive = true;
    isPlatformPaySupported(
      Platform.OS === 'android' ? { googlePay: { testEnv: googlePayTestEnv() } } : undefined,
    ).then((ok) => { if (alive) setWalletReady(!!ok); }).catch(() => { if (alive) setWalletReady(false); });
    return () => { alive = false; };
  }, []);

  const blocked = !!disabled || !!busy;

  return (
    <View style={{ gap: Spacing.sm }}>
      {busy ? <ActivityIndicator color={Colors.accent} /> : null}
      {walletReady ? (
        <PlatformPayButton
          onPress={onWalletPay}
          disabled={blocked}
          type={Platform.OS === 'ios'
            ? (walletLabel === 'topup' ? PlatformPay.ButtonType.TopUp : PlatformPay.ButtonType.Buy)
            : PlatformPay.ButtonType.Pay}
          appearance={PlatformPay.ButtonStyle.Black}
          borderRadius={Radius.md}
          style={{ width: '100%', height: 48, opacity: blocked ? 0.5 : 1 }}
        />
      ) : null}
      {showCashApp && onCashApp ? (
        <TouchableOpacity
          onPress={onCashApp}
          disabled={blocked}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Cash App Pay"
          style={{
            height: 48,
            borderRadius: Radius.md,
            backgroundColor: '#00D64F',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: 8,
            opacity: blocked ? 0.5 : 1,
          }}
        >
          <View style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#00D64F', fontWeight: '900', fontSize: 14 }}>$</Text>
          </View>
          <Text style={{ color: '#000', fontWeight: '800', fontSize: FontSize.md }}>Cash App Pay</Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity
        onPress={onCard}
        disabled={blocked}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Pay with card"
        style={{
          height: 48,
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
    </View>
  );
}
