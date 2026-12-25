import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors, FontSize, Radius, Spacing, Shadow } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { TourTarget } from '@/components/TourTarget';

export type BuySegment = 'matches' | 'all' | 'mine';

export function BuyNavPills({
  segment,
  onSegment,
  matchCount,
}: {
  segment: BuySegment;
  onSegment: (segment: BuySegment) => void;
  matchCount?: number;
}) {
  useTheme();

  const options: { key: BuySegment; label: string }[] = [
    { key: 'matches', label: matchCount ? `My Matches · ${matchCount}` : 'My Matches' },
    { key: 'all', label: 'All Leads' },
    { key: 'mine', label: 'My Leads' },
  ];

  return (
    <TourTarget id="buy-pills">
    <View style={[styles.segment, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
      {options.map((option) => {
        const active = segment === option.key;
        return (
          <TouchableOpacity
            key={option.key}
            onPress={() => onSegment(option.key)}
            style={[styles.segmentBtn, active && { backgroundColor: Colors.orange }]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label}
          >
            <Text
              numberOfLines={1}
              style={{ color: active ? '#fff' : Colors.muted, fontWeight: '800', fontSize: FontSize.xs }}
            >
              {option.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
    </TourTarget>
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
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: 4,
    borderRadius: Radius.md,
  },
});
