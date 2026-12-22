import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors, FontSize, Spacing } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { Button } from '@/components/Button';

export function EmptyState({
  emoji,
  title,
  body,
  actionLabel,
  onAction,
}: {
  emoji: string;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  useTheme();
  return (
    <View style={styles.wrap} accessibilityRole="summary">
      <Text style={styles.emoji}>{emoji}</Text>
      <Text style={[styles.title, { color: Colors.foreground }]}>{title}</Text>
      <Text style={[styles.body, { color: Colors.muted }]}>{body}</Text>
      {actionLabel && onAction ? (
        <View style={{ marginTop: Spacing.md, alignSelf: 'stretch' }}>
          <Button label={actionLabel} onPress={onAction} fullWidth />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: Spacing.xl, paddingHorizontal: Spacing.md, gap: Spacing.sm },
  emoji: { fontSize: 40 },
  title: { fontSize: FontSize.md, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: FontSize.sm, textAlign: 'center', lineHeight: 20 },
});
