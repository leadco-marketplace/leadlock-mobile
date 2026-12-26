import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors, FontSize, Radius, Spacing } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { key: T; label: string }[];
  onChange: (key: T) => void;
}) {
  useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }]}>
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <TouchableOpacity
            key={opt.key}
            onPress={() => onChange(opt.key)}
            style={[styles.btn, active && { backgroundColor: Colors.orange }]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={opt.label}
            activeOpacity={0.8}
          >
            <Text style={[styles.label, { color: active ? '#fff' : Colors.muted }]}>{opt.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: 4,
    gap: 4,
  },
  btn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
  },
  label: { fontSize: FontSize.sm, fontWeight: '700' },
});
