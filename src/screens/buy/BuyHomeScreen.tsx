import React, { useState } from 'react';
import { View } from 'react-native';
import { LiveFeedScreen } from '@/screens/buyer/LiveFeedScreen';
import { MyLeadsScreen } from '@/screens/buyer/MyLeadsScreen';
import { SegmentedControl } from '@/components/SegmentedControl';
import { RoleEnableCard } from '@/components/RoleEnableCard';
import { ScreenShell } from '@/components/ScreenShell';
import { GuestLockedScreen } from '@/screens/shared/GuestLockedScreen';
import { useAuth } from '@/contexts/AuthContext';
import { Spacing } from '@/theme';
import { useNavigation } from '@react-navigation/native';
import { TouchableOpacity, Text } from 'react-native';
import { Colors, FontSize, Radius } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';

export function BuyHomeScreen() {
  const { profile, isGuest } = useAuth();
  useTheme();
  const navigation = useNavigation<any>();
  const canBuy = isGuest || !!profile?.can_buy || profile?.role === 'buyer' || profile?.role === 'admin';
  const [tab, setTab] = useState<'feed' | 'mine'>('feed');

  if (!canBuy) {
    return (
      <ScreenShell title="Buy" subtitle="Unlock local jobs in your trades" scrollable>
        <RoleEnableCard missing="buyer" />
      </ScreenShell>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: Spacing.sm }}>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { key: 'feed', label: 'Live feed' },
            { key: 'mine', label: 'My leads' },
          ]}
        />
        {!isGuest && (
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <TouchableOpacity
              onPress={() => navigation.navigate('CallStats')}
              style={{ flex: 1, paddingVertical: 8, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border2, alignItems: 'center' }}
              accessibilityRole="button"
              accessibilityLabel="Call stats"
            >
              <Text style={{ color: Colors.foreground, fontSize: FontSize.xs, fontWeight: '700' }}>Call stats</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => navigation.navigate('AutoBuy')}
              style={{ flex: 1, paddingVertical: 8, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border2, alignItems: 'center' }}
              accessibilityRole="button"
              accessibilityLabel="Auto-buy"
            >
              <Text style={{ color: Colors.foreground, fontSize: FontSize.xs, fontWeight: '700' }}>Auto-buy</Text>
            </TouchableOpacity>
            {(!profile?.can_sell) && (
              <TouchableOpacity
                onPress={() => navigation.navigate('Sell')}
                style={{ flex: 1, paddingVertical: 8, borderRadius: Radius.md, backgroundColor: Colors.orange, alignItems: 'center' }}
                accessibilityRole="button"
                accessibilityLabel="Sell your leads"
              >
                <Text style={{ color: '#fff', fontSize: FontSize.xs, fontWeight: '700' }}>Sell your leads</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
      {tab === 'feed'
        ? <LiveFeedScreen />
        : (isGuest ? <GuestLockedScreen tab="myleads" /> : <MyLeadsScreen />)}
    </View>
  );
}
