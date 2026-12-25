import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { RoleEnableCard } from '@/components/RoleEnableCard';
import { SkeletonList } from '@/components/Skeleton';
import { SalesDonut, categorySalesFromLeads, type CategorySale } from '@/components/SalesDonut';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { providerApi } from '@/lib/api';
import { sellerApi } from '@/api/seller';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { TourTarget } from '@/components/TourTarget';

function money(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function SellHomeScreen() {
  useTheme();
  const { profile } = useAuth();
  const navigation = useNavigation<any>();
  const canSell = !!profile?.can_sell || profile?.role === 'provider' || profile?.role === 'admin';
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [earnings, setEarnings] = useState(0);
  const [sold, setSold] = useState(0);
  const [categoryStats, setCategoryStats] = useState<CategorySale[]>([]);
  const [smsNumber, setSmsNumber] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canSell) { setLoading(false); return; }
    try {
      const [subs, sms] = await Promise.all([
        providerApi.getSubmissions(),
        sellerApi.sms().catch(() => null),
      ]);
      setEarnings(subs.totalEarningsCents ?? 0);
      setSold(subs.soldCount ?? 0);
      setCategoryStats(categorySalesFromLeads(subs.leads ?? []));
      setSmsNumber(sms?.channel?.phone_number ?? null);
    } catch {
      /* keep last known values */
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canSell]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!canSell) {
    return (
      <ScreenShell title="Sell" subtitle="Turn extra jobs into income" scrollable>
        <RoleEnableCard missing="provider" />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      title="Sell"
      subtitle="Your seller tools"
      onRefresh={() => { setRefreshing(true); load(); }}
      refreshing={refreshing}
    >
      {loading ? <SkeletonList count={3} /> : (
        <TourTarget id="sell-hub">
        <>
          <TouchableOpacity
            onPress={() => navigation.navigate('MySubmissions')}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="My Submissions"
          >
            <SalesDonut stats={categoryStats} totalCents={earnings} soldCount={sold} />
          </TouchableOpacity>

          <HubRow
            title="My Submissions"
            subtitle={`${sold} sold · ${money(earnings)} earned`}
            onPress={() => navigation.navigate('MySubmissions')}
          />
          <HubRow
            title="My Categories"
            subtitle="The trades you sell leads in"
            onPress={() => navigation.navigate('ProviderAreas')}
          />
          <HubRow
            title="Chat Submit"
            subtitle="Describe the job and Nabbit writes the lead"
            onPress={() => navigation.navigate('LeadChat')}
          />
          <HubRow
            title="Text-to-Submit"
            subtitle={smsNumber ? `Your number: ${smsNumber}` : 'Get a dedicated number and text leads in'}
            onPress={() => navigation.navigate('TextToSubmit')}
          />
          <HubRow
            title="API & Widget"
            subtitle="Masked keys, embed snippet, and landing pages"
            onPress={() => navigation.navigate('ApiWidget')}
          />
          <HubRow
            title="Announcements"
            subtitle="Updates and offers from Nabbit"
            onPress={() => navigation.navigate('Announcements')}
          />
        </>
        </TourTarget>
      )}
    </ScreenShell>
  );
}

function HubRow({ title, subtitle, onPress }: { title: string; subtitle: string; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.row, { backgroundColor: Colors.panel, borderColor: Colors.border2 }]}
      accessibilityRole="button"
      accessibilityLabel={title}
      activeOpacity={0.8}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: Colors.foreground, fontSize: FontSize.md, fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 3 }}>{subtitle}</Text>
      </View>
      <Text style={{ color: Colors.muted, fontSize: 22 }}>›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
});
