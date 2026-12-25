import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonList } from '@/components/Skeleton';
import { providerApi, reachApi, type ProviderLead } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { TourTarget } from '@/components/TourTarget';

type InboxRow = {
  lead: ProviderLead;
  unread: number;
  preview: string;
};

export function InboxScreen() {
  useTheme();
  const { profile } = useAuth();
  const navigation = useNavigation<any>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rows, setRows] = useState<InboxRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [unread, subs] = await Promise.all([
        reachApi.unread().catch(() => ({ total: 0, byLeadId: {} as Record<string, number> })),
        providerApi.getSubmissions().catch(() => ({ leads: [] as ProviderLead[] })),
      ]);
      const byLead = unread.byLeadId ?? {};
      const leads = (subs.leads ?? []).slice(0, 40);
      const histories = await Promise.all(leads.map(async (lead) => {
        try {
          const thread = await reachApi.history({ leadId: lead.id });
          return { lead, thread };
        } catch {
          return { lead, thread: null };
        }
      }));
      const next: InboxRow[] = [];
      for (const { lead, thread } of histories) {
        const messages = thread?.messages ?? [];
        const unreadCount = byLead[lead.id] ?? 0;
        if (!messages.length && unreadCount <= 0) continue;
        const last = messages[messages.length - 1];
        next.push({
          lead,
          unread: unreadCount,
          preview: last?.label || (last?.chip ? String(last.chip).replace(/_/g, ' ') : 'Buyer message'),
        });
      }
      next.sort((a, b) => b.unread - a.unread);
      setRows(next);
      setError(null);
    } catch (e: any) {
      setRows([]);
      setError(e?.message ?? 'Could not load messages.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const canSell = !!profile?.can_sell || profile?.role === 'provider' || profile?.role === 'admin';

  return (
    <ScreenShell
      title="Inbox"
      subtitle="Messages from buyers about leads you submitted"
      onRefresh={() => { setRefreshing(true); load(); }}
      refreshing={refreshing}
    >
      <TourTarget id="inbox-body">
      {!canSell ? (
        <EmptyState
          emoji="💬"
          title="No buyer messages"
          body="When you submit leads, buyers can message you here if they get no answer, a wrong number, or need help."
        />
      ) : loading ? <SkeletonList count={3} /> : error ? (
        <EmptyState emoji="⚠️" title="Couldn't load messages" body={error} />
      ) : rows.length === 0 ? (
        <EmptyState
          emoji="💬"
          title="No buyer messages yet"
          body="If a buyer can't reach the customer — no answer, wrong number, or needs help — the conversation shows up here, grouped by lead."
        />
      ) : rows.map((row) => (
        <TouchableOpacity
          key={row.lead.id}
          onPress={() => navigation.navigate('ReachChat', { leadId: row.lead.id, leadCode: row.lead.lead_code })}
          style={{ backgroundColor: Colors.panel, borderColor: row.unread ? Colors.orange : Colors.border2, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md }}
          accessibilityRole="button"
          accessibilityLabel={`Messages for ${row.lead.service_category}`}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{row.lead.service_category}</Text>
              <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 4 }}>
                {row.lead.lead_code ? `#${row.lead.lead_code} · ` : ''}
                {row.lead.nationwide ? 'Nationwide' : `${row.lead.city}, ${row.lead.state}`}
              </Text>
              <Text style={{ color: Colors.text, fontSize: FontSize.sm, marginTop: 4 }} numberOfLines={1}>{row.preview}</Text>
            </View>
            {row.unread > 0 ? (
              <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.orange }}>
                <Text style={{ color: '#fff', fontSize: FontSize.xs, fontWeight: '800' }}>{row.unread}</Text>
              </View>
            ) : null}
          </View>
        </TouchableOpacity>
      ))}
      </TourTarget>
    </ScreenShell>
  );
}
