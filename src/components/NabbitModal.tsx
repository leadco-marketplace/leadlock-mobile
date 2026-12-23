import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius, Shadow } from '@/theme';
import { friendlyMessage, looksLikeErrorCode } from '@/lib/friendlyError';

export type NabbitAlertButton = {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

type AlertRequest = {
  title: string;
  message?: string;
  buttons: NabbitAlertButton[];
};

let present: ((req: AlertRequest) => void) | null = null;
const queue: AlertRequest[] = [];

function cleanMessage(message?: string): string | undefined {
  if (!message) return undefined;
  if (looksLikeErrorCode(message)) return friendlyMessage(message);
  return message;
}

/** Drop-in replacement for nabbitAlert. Renders the branded Nabbit modal. */
export function nabbitAlert(
  title: string,
  message?: string,
  buttons?: NabbitAlertButton[],
): void {
  const req: AlertRequest = {
    title,
    message: cleanMessage(message),
    buttons: buttons?.length ? buttons : [{ text: 'OK' }],
  };
  if (present) present(req);
  else queue.push(req);
}

function NabbitMark({ size = 36 }: { size?: number }) {
  const gap = Math.round(size * 0.08);
  const cell = Math.round((size - gap * 2) / 3);
  const br = Math.round(cell * 0.28);
  const rows = [
    ['#152244', '#5078D8', '#8898DC'],
    ['#7050CC', '#D87828', '#D87828'],
    ['#5C38B8', '#D87828', '#A84C18'],
  ];
  return (
    <View>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', marginBottom: r < 2 ? gap : 0 }}>
          {row.map((color, c) => (
            <View
              key={c}
              style={{
                width: cell,
                height: cell,
                borderRadius: br,
                backgroundColor: color,
                marginRight: c < 2 ? gap : 0,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

export function NabbitModalHost() {
  useTheme();
  const [current, setCurrent] = useState<AlertRequest | null>(null);

  useEffect(() => {
    present = (req) => setCurrent(req);
    if (queue.length) setCurrent(queue.shift() ?? null);
    return () => { present = null; };
  }, []);

  function close(button?: NabbitAlertButton) {
    setCurrent(null);
    button?.onPress?.();
    if (queue.length) setTimeout(() => setCurrent(queue.shift() ?? null), 0);
  }

  const buttons = current?.buttons ?? [];

  return (
    <Modal visible={!!current} transparent animationType="fade" onRequestClose={() => close(buttons.find((b) => b.style === 'cancel'))}>
      <Pressable style={styles.backdrop} onPress={() => close(buttons.find((b) => b.style === 'cancel') ?? buttons[0])}>
        <Pressable style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }, Shadow.card]} onPress={() => {}}>
          <View style={styles.brand}>
            <NabbitMark />
            <Text style={[styles.brandName, { color: Colors.foreground }]}>Nabbit</Text>
          </View>
          <Text style={[styles.title, { color: Colors.foreground }]}>{current?.title}</Text>
          {current?.message ? (
            <Text style={[styles.message, { color: Colors.text }]}>{current.message}</Text>
          ) : null}
          <View style={styles.actions}>
            {buttons.map((button) => {
              const cancel = button.style === 'cancel';
              const destructive = button.style === 'destructive';
              if (!cancel && !destructive) {
                return (
                  <TouchableOpacity key={button.text} onPress={() => close(button)} activeOpacity={0.85} accessibilityRole="button">
                    <LinearGradient colors={['#1d4ed8', '#3b82f6']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primary}>
                      <Text style={styles.primaryText}>{button.text}</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                );
              }
              return (
                <TouchableOpacity
                  key={button.text}
                  onPress={() => close(button)}
                  style={[styles.secondary, { borderColor: destructive ? Colors.danger : Colors.borderOrange, backgroundColor: Colors.panel2 }]}
                  accessibilityRole="button"
                >
                  <Text style={{ color: destructive ? Colors.danger : Colors.foreground, fontWeight: '800' }}>{button.text}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8,16,30,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: 4 },
  brandName: { fontSize: FontSize.md, fontWeight: '800' },
  title: { fontSize: FontSize.lg, fontWeight: '800' },
  message: { fontSize: FontSize.sm, lineHeight: 20 },
  actions: { gap: Spacing.sm, marginTop: Spacing.sm },
  primary: { borderRadius: Radius.md, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '800', fontSize: FontSize.md },
  secondary: { borderWidth: 1.5, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
});
