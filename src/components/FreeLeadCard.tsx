import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { walletApi, type FreeLeadCredits } from '@/api/wallet';
import { Colors, FontSize, Radius, Spacing } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';

export function FreeLeadCard() {
  useTheme();
  const { profile, isGuest } = useAuth();
  const canBuy = !isGuest && (!!profile?.can_buy || profile?.role === 'buyer' || profile?.role === 'admin');
  const [credits, setCredits] = useState<FreeLeadCredits | null>(null);

  useFocusEffect(useCallback(() => {
    if (!canBuy) {
      setCredits(null);
      return;
    }
    let alive = true;
    walletApi.summary()
      .then((summary) => { if (alive) setCredits(summary.freeLeadCredits); })
      .catch(() => { if (alive) setCredits(null); });
    return () => { alive = false; };
  }, [canBuy]));

  if (!credits || credits.count <= 0) return null;
  if (credits.expiresAt && new Date(credits.expiresAt).getTime() <= Date.now()) return null;

  const expiry = credits.expiresAt
    ? new Date(credits.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : null;

  return (
    <View style={{
      backgroundColor: 'rgba(52,211,153,0.12)',
      borderColor: Colors.good,
      borderWidth: 1.5,
      borderRadius: Radius.lg,
      padding: Spacing.md,
      marginBottom: Spacing.sm,
    }}>
      <Text style={{ color: Colors.good, fontWeight: '800', fontSize: FontSize.base }}>Your next lead is free</Text>
      <Text style={{ color: Colors.text, fontSize: FontSize.sm, marginTop: 4, lineHeight: 18 }}>
        {credits.count === 1 ? '1 free lead is ready.' : `${credits.count} free leads are ready.`}
        {expiry ? ` Use it by ${expiry}.` : ''}
      </Text>
    </View>
  );
}
