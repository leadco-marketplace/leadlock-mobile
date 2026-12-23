import React, { useCallback, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Keyboard } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenShell } from '@/components/ScreenShell';
import { Button } from '@/components/Button';
import { SkeletonList } from '@/components/Skeleton';
import { nabbitAlert } from '@/components/NabbitModal';
import { accountApi, type CallingPhone } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, FontSize, Spacing, Radius } from '@/theme';
import { friendlyMessage } from '@/lib/friendlyError';

function digitsOf(phone: string): string {
  return phone.replace(/\D/g, '');
}

function formatPhone(phone: string): string {
  const d = digitsOf(phone);
  if (d.length === 11 && d.startsWith('1')) {
    return `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  }
  if (d.length === 10) {
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  }
  return phone;
}

function samePhone(a: string, b: string): boolean {
  const left = digitsOf(a);
  const right = digitsOf(b);
  if (!left || !right) return false;
  return left === right || left.endsWith(right) || right.endsWith(left);
}

export function CallingPhonesScreen() {
  useTheme();
  const { profile } = useAuth();
  const registered = profile?.phone?.trim() || '';
  const [loading, setLoading] = useState(true);
  const [phones, setPhones] = useState<CallingPhone[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<'idle' | 'number' | 'code'>('idle');
  const [phoneInput, setPhoneInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [pendingPhone, setPendingPhone] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const rows = await accountApi.callingPhones();
      setPhones(rows.filter((row) => !registered || !samePhone(row.phone, registered)));
      setLoadError(null);
    } catch (e) {
      setLoadError(friendlyMessage(e, 'Could not load calling phones.'));
    } finally {
      setLoading(false);
    }
  }, [registered]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function sendCode() {
    const phone = phoneInput.trim();
    if (digitsOf(phone).length < 10) {
      nabbitAlert('Check the number', 'Enter a valid phone number.');
      return;
    }
    setBusy(true);
    try {
      await accountApi.sendCallingPhoneCode(phone);
      setPendingPhone(phone);
      setCodeInput('');
      setStep('code');
    } catch (e) {
      nabbitAlert('Could not send code', friendlyMessage(e, 'Could not send a verification code.'));
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode() {
    if (codeInput.length < 4) {
      nabbitAlert('Enter the code', 'Enter the code from the text message.');
      return;
    }
    setBusy(true);
    try {
      await accountApi.verifyCallingPhone(pendingPhone, codeInput);
      setStep('idle');
      setPhoneInput('');
      setCodeInput('');
      setPendingPhone('');
      await load();
    } catch (e) {
      nabbitAlert('Could not verify', friendlyMessage(e, 'That code could not be verified.'));
    } finally {
      setBusy(false);
    }
  }

  function remove(phone: CallingPhone) {
    nabbitAlert('Remove phone', `Remove ${formatPhone(phone.phone)} from your calling phones?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await accountApi.deleteCallingPhone(phone.id);
            await load();
          } catch (e) {
            nabbitAlert('Could not remove phone', friendlyMessage(e, 'Could not remove that phone.'));
          }
        },
      },
    ]);
  }

  return (
    <ScreenShell title="Calling phones" subtitle="Numbers that can call a lead directly" onRefresh={load} refreshing={loading}>
      {loading ? <SkeletonList /> : (
        <>
          <Text style={{ color: Colors.muted, fontSize: FontSize.sm, lineHeight: 19 }}>
            Calls from these numbers connect directly without a code.
          </Text>
          {loadError ? <Text style={{ color: Colors.warn }}>{loadError}</Text> : null}

          <View style={{ backgroundColor: Colors.panel, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border2, padding: Spacing.md, gap: 4 }}>
            <Text style={{ color: Colors.orange, fontWeight: '800', fontSize: FontSize.xs }}>Registered</Text>
            <Text style={{ color: Colors.foreground, fontWeight: '700', fontSize: FontSize.md }}>
              {registered ? formatPhone(registered) : 'No phone on your account yet'}
            </Text>
          </View>

          {phones.map((phone) => (
            <View key={phone.id} style={{ backgroundColor: Colors.panel, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border2, padding: Spacing.md, flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: Colors.foreground, fontWeight: '700', flex: 1 }}>{formatPhone(phone.phone)}</Text>
              <TouchableOpacity onPress={() => remove(phone)} accessibilityRole="button" accessibilityLabel={`Remove ${formatPhone(phone.phone)}`}>
                <Text style={{ color: Colors.danger, fontWeight: '700' }}>Remove</Text>
              </TouchableOpacity>
            </View>
          ))}

          {step === 'idle' ? (
            <Button label="Add phone" onPress={() => { setPhoneInput(''); setStep('number'); }} fullWidth />
          ) : null}

          {step === 'number' ? (
            <View style={{ gap: Spacing.sm }}>
              <TextInput
                value={phoneInput}
                onChangeText={setPhoneInput}
                placeholder="+1 (555) 000-0000"
                placeholderTextColor={Colors.placeholder}
                keyboardType="phone-pad"
                autoFocus
                accessibilityLabel="Phone number"
                style={{ borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.md, padding: Spacing.md, color: Colors.foreground, backgroundColor: Colors.panel }}
              />
              <Button label={busy ? 'Sending…' : 'Send code'} onPress={sendCode} loading={busy} fullWidth />
              <Button label="Cancel" variant="ghost" onPress={() => setStep('idle')} fullWidth />
            </View>
          ) : null}

          {step === 'code' ? (
            <View style={{ gap: Spacing.sm }}>
              <Text style={{ color: Colors.muted, fontSize: FontSize.sm }}>
                Code sent to {formatPhone(pendingPhone)}. Check your messages.
              </Text>
              <TextInput
                value={codeInput}
                onChangeText={(value) => {
                  const digits = value.replace(/\D/g, '').slice(0, 6);
                  setCodeInput(digits);
                  if (digits.length === 6) Keyboard.dismiss();
                }}
                placeholder="Verification code"
                placeholderTextColor={Colors.placeholder}
                keyboardType="number-pad"
                maxLength={6}
                autoFocus
                accessibilityLabel="Verification code"
                style={{ borderWidth: 1, borderColor: Colors.border2, borderRadius: Radius.md, padding: Spacing.md, color: Colors.foreground, backgroundColor: Colors.panel }}
              />
              <Button label={busy ? 'Verifying…' : 'Verify'} onPress={verifyCode} loading={busy} fullWidth />
              <Button label="Re-enter number" variant="ghost" onPress={() => setStep('number')} fullWidth />
            </View>
          ) : null}
        </>
      )}
    </ScreenShell>
  );
}
