import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonList } from '@/components/Skeleton';
import { broadcastsApi, reachApi, type Announcement } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

export function InboxScreen() {
  useTheme();
  const { profile } = useAuth();
  const navigation = useNavigation<any>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState<Announcement[]>([]);
  const [unreadReach, setUnreadReach] = useState(0);

  const load = useCallback(async () => {
    try {
      const inbox = await broadcastsApi.inbox();
      setItems(inbox.items ?? []);
      if (profile?.can_sell) {
        const unread = await reachApi.unread().catch(() => ({ total: 0 }));
        setUnreadReach(unread.total ?? 0);
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile?.can_sell]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <ScreenShell
      title="Inbox"
      subtitle="Alerts, messages, and announcements"
      onRefresh={() => { setRefreshing(true); load(); }}
      refreshing={refreshing}
    >
      <TouchableOpacity
        onPress={() => navigation.navigate('AlertSettings')}
        style={{ backgroundColor: Colors.panel, borderColor: Colors.borderOrange, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md }}
        accessibilityRole="button"
        accessibilityLabel="Lead alert settings"
      >
        <Text style={{ color: Colors.foreground, fontWeight: '700' }}>Lead alert settings</Text>
        <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 4 }}>Trades, areas, push, email, and SMS</Text>
      </TouchableOpacity>

      {profile?.can_sell ? (
        <TouchableOpacity
          onPress={() => navigation.navigate('Messages')}
          style={{ backgroundColor: Colors.panel, borderColor: Colors.border2, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md }}
          accessibilityRole="button"
          accessibilityLabel="Buyer messages"
        >
          <Text style={{ color: Colors.foreground, fontWeight: '700' }}>
            Buyer messages{unreadReach > 0 ? ` · ${unreadReach} unread` : ''}
          </Text>
          <Text style={{ color: Colors.muted, fontSize: FontSize.xs, marginTop: 4 }}>Reply when a buyer cannot reach a customer</Text>
        </TouchableOpacity>
      ) : null}

      {loading ? <SkeletonList count={3} /> : items.length === 0 ? (
        <EmptyState
          emoji="🔔"
          title="You're all caught up"
          body="New lead alerts and announcements will land here."
        />
      ) : items.map((it) => (
        <TouchableOpacity
          key={it.recipient_id}
          onPress={() => navigation.navigate('Announcements')}
          style={{ backgroundColor: Colors.panel, borderColor: it.read ? Colors.border : Colors.orange, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md }}
          accessibilityRole="button"
          accessibilityLabel={it.title}
        >
          <Text style={{ color: Colors.foreground, fontWeight: '700' }}>{it.title}</Text>
          <Text style={{ color: Colors.muted, fontSize: FontSize.sm, marginTop: 4 }} numberOfLines={2}>{it.body}</Text>
        </TouchableOpacity>
      ))}
    </ScreenShell>
  );
}
