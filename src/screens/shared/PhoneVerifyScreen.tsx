import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Keyboard } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { phoneVerifyApi } from '@/lib/api';
import { Colors, FontSize, Spacing, Radius } from '@/theme';

/**
 * Mandatory phone verification. Reached when a purchase, deposit, or call
 * endpoint returns phone_unverified. There is no skip / verify-later path.
 */
export function PhoneVerifyScreen() {
  const { profile, refreshProfile } = useAuth();
  const { mode } = useTheme();
  const navigation = useNavigation<any>();
  const styles = useMemo(() => makeStyles(), [mode]);

  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function sendCode() {
    if (!phone.trim()) { setError('Enter your phone number first.'); return; }
    setBusy(true);
    setError(null);
    try {
      const res = await phoneVerifyApi.sendCode(phone.trim());
      if (res.phone) setPhone(res.phone);
      setCodeSent(true);
    } catch (e: any) {
      setError(e?.message ?? 'Could not send the code. Check the number and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (code.trim().length < 6) { setError('Enter the 6-digit code.'); return; }
    setBusy(true);
    setError(null);
    try {
      await phoneVerifyApi.verifyCode(code.trim());
      await refreshProfile();
      setDone(true);
    } catch (e: any) {
      setError(e?.message ?? 'Incorrect code.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenShell title="Verify your phone" subtitle="A verified number is required to use your account">
      <View style={styles.card}>
        {done ? (
          <>
            <Text style={styles.success}>Phone verified.</Text>
            <Button label="Continue" onPress={() => navigation.goBack()} fullWidth />
          </>
        ) : (
          <>
            <Text style={styles.hint}>
              We text a 6-digit code to confirm this number. You need a verified phone to finish signing up and to buy or call leads.
            </Text>
            <TextInput
              value={phone}
              onChangeText={(v) => {
                setPhone(v);
                if (codeSent) { setCodeSent(false); setCode(''); }
              }}
              placeholder="(555) 000-0000"
              placeholderTextColor={Colors.placeholder}
              keyboardType="phone-pad"
              editable={!busy}
              style={styles.input}
            />
            <Button
              label={codeSent ? 'Resend code' : 'Send code'}
              onPress={sendCode}
              loading={busy && !codeSent}
              fullWidth
            />
            {codeSent ? (
              <>
                <TextInput
                  value={code}
                  onChangeText={(v) => {
                    const digits = v.replace(/\D/g, '').slice(0, 6);
                    setCode(digits);
                    if (digits.length === 6) Keyboard.dismiss();
                  }}
                  placeholder="6-digit code"
                  placeholderTextColor={Colors.placeholder}
                  keyboardType="number-pad"
                  maxLength={6}
                  style={styles.input}
                />
                <Button label="Verify" onPress={verify} loading={busy && codeSent} fullWidth />
              </>
            ) : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backLink}>
              <Text style={styles.backText}>Back</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </ScreenShell>
  );
}

function makeStyles() {
  return StyleSheet.create({
    card: {
      backgroundColor: Colors.panel,
      borderRadius: Radius.lg,
      borderWidth: 1,
      borderColor: Colors.border,
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    hint: { color: Colors.muted, fontSize: FontSize.sm, lineHeight: 20 },
    input: {
      borderWidth: 1,
      borderColor: Colors.border2,
      backgroundColor: Colors.panel2,
      color: Colors.foreground,
      borderRadius: Radius.md,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
      fontSize: FontSize.md,
    },
    error: { color: Colors.danger, fontSize: FontSize.sm },
    success: { color: '#4ade80', fontSize: FontSize.md, fontWeight: '700' },
    backLink: { alignItems: 'center', paddingVertical: Spacing.sm },
    backText: { color: Colors.muted, fontSize: FontSize.sm, fontWeight: '600' },
  });
}
