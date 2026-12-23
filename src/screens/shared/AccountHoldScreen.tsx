import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { openExternal } from '@/lib/openLink';
import { BASE } from '@/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

const LOGO = require('../../../assets/nabbit-logo.png');

export function AccountHoldScreen() {
  useTheme();
  const { signOut } = useAuth();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: Colors.bg }]}>
      <View style={[styles.card, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange }]}>
        <Image source={LOGO} style={styles.logo} accessibilityLabel="Nabbit" />
        <Text style={[styles.title, { color: Colors.foreground }]}>
          Your account is on hold because of a payment dispute
        </Text>
        <Text style={[styles.body, { color: Colors.text }]}>
          Buying and the rest of the app stay paused until the dispute is resolved.
        </Text>
        <Button
          label="Repay"
          onPress={() => { openExternal(`${BASE}/account/repay-chargeback`); }}
          fullWidth
        />
        <Button
          label="Contact support"
          variant="secondary"
          onPress={() => { openExternal('mailto:support@nabbitmarketplace.com?subject=Account%20on%20hold'); }}
          fullWidth
        />
        <Button label="Sign out" variant="ghost" onPress={() => { signOut(); }} fullWidth />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  card: { borderWidth: 1, borderRadius: Radius.xl, padding: Spacing.lg, gap: Spacing.md, alignItems: 'stretch' },
  logo: { width: 56, height: 56, alignSelf: 'center' },
  title: { fontSize: FontSize.lg, fontWeight: '800', textAlign: 'center' },
  body: { fontSize: FontSize.sm, textAlign: 'center', lineHeight: 20 },
});
