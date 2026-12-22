import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Colors, FontSize, Radius, Spacing, Shadow } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';

export function BuyNavPills({
  tab,
  onTab,
}: {
  tab: 'feed' | 'mine';
  onTab: (tab: 'feed' | 'mine') => void;
}) {
  useTheme();
  const navigation = useNavigation<any>();
  const { profile, isGuest } = useAuth();

  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={[styles.segment, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
        {([
          ['feed', 'Live feed'],
          ['mine', 'My leads'],
        ] as const).map(([key, label]) => {
          const active = tab === key;
          return (
            <TouchableOpacity
              key={key}
              onPress={() => onTab(key)}
              style={[styles.segmentBtn, active && { backgroundColor: Colors.orange }]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={label}
            >
              <Text style={{ color: active ? '#fff' : Colors.muted, fontWeight: '800', fontSize: FontSize.sm }}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {!isGuest && (
        <View style={styles.row}>
          <GlowPill label="Call stats" onPress={() => navigation.navigate('CallStats')} />
          <GlowPill label="Auto-buy" onPress={() => navigation.navigate('AutoBuy')} />
          {!profile?.can_sell && (
            <GlowPill label="Sell your leads" onPress={() => navigation.navigate('MainTabs', { screen: 'Sell' })} accent />
          )}
        </View>
      )}
    </View>
  );
}

function GlowPill({ label, onPress, accent }: { label: string; onPress: () => void; accent?: boolean }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.pill,
        {
          backgroundColor: accent ? Colors.orange : Colors.panel,
          borderColor: Colors.borderOrange,
          shadowColor: Colors.glowColor,
        },
      ]}
    >
      <Text style={{ color: accent ? '#fff' : Colors.foreground, fontWeight: '800', fontSize: FontSize.xs }}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    borderWidth: 2,
    borderRadius: Radius.lg,
    padding: 4,
    gap: 4,
    ...Shadow.card,
  },
  segmentBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  pill: {
    borderWidth: 2,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    ...Shadow.card,
  },
});
