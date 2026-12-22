import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { RoleEnableCard } from '@/components/RoleEnableCard';
import { SkeletonList } from '@/components/Skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { providerApi } from '@/lib/api';
import { sellerApi } from '@/api/seller';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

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
  const [live, setLive] = useState(0);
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
      setLive(subs.liveCount ?? 0);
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
      subtitle="Submit leads, track sales, get paid"
      onRefresh={() => { setRefreshing(true); load(); }}
      refreshing={refreshing}
    >
      {loading ? <SkeletonList count={3} /> : (
        <>
          <View style={styles.stats}>
            <Stat label="Earnings" value={money(earnings)} />
            <Stat label="Sold" value={String(sold)} />
            <Stat label="Live" value={String(live)} />
          </View>

          <HubRow
            title="Submit a lead"
            subtitle="Fill the form with the customer's job details"
            onPress={() => navigation.navigate('SubmitLead')}
          />
          <HubRow
            title="Chat to submit"
            subtitle="Describe the job and Nabbit writes the lead"
            onPress={() => navigation.navigate('LeadChat')}
          />
          <HubRow
            title="Text / SMS to Submit"
            subtitle={smsNumber ? `Your number: ${smsNumber}` : 'Get a dedicated number and text leads in'}
            onPress={() => navigation.navigate('TextToSubmit')}
          />
          <HubRow
            title="My submissions"
            subtitle="Edit, resubmit, and follow each lead"
            onPress={() => navigation.navigate('MySubmissions')}
          />
          <HubRow
            title="Trades and areas"
            subtitle="Choose the categories and cities you cover"
            onPress={() => navigation.navigate('ProviderAreas')}
          />
          <HubRow
            title="Payouts"
            subtitle="Connect Stripe and withdraw earnings"
            onPress={() => navigation.navigate('Payout')}
          />
        </>
      )}
    </ScreenShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={[styles.stat, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }]}>
      <Text style={{ color: Colors.muted, fontSize: FontSize.xs, fontWeight: '700' }}>{label.toUpperCase()}</Text>
      <Text style={{ color: Colors.foreground, fontSize: FontSize.md, fontWeight: '800' }}>{value}</Text>
    </View>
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
  stats: { flexDirection: 'row', gap: Spacing.sm },
  stat: { flex: 1, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.sm, gap: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
});
