import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  PURCHASE_REPORT_REASONS,
  REPORT_NOTES_MAX,
  reportsApi,
  type PurchaseReportReason,
} from '@/lib/api';
import { ApiError } from '@/api/client';
import { Colors, FontSize, Radius, Spacing } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { friendlyError } from '@/lib/friendlyError';

const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export function reportReasonLabel(reason?: string | null): string | null {
  return PURCHASE_REPORT_REASONS.find((r) => r.code === reason)?.label ?? null;
}

export function ReportProblemLink({
  purchaseId,
  purchasedAt,
  reportStatus,
  reportReason,
}: {
  purchaseId: string;
  purchasedAt?: string | null;
  reportStatus?: string | null;
  reportReason?: string | null;
}) {
  useTheme();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<PurchaseReportReason | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reported, setReported] = useState(!!reportStatus);
  const [savedReason, setSavedReason] = useState(reportReason ?? null);
  const [hidden, setHidden] = useState(false);

  const windowOpen = withinReportWindow(purchasedAt);

  if (hidden) return null;

  if (reported || reportStatus) {
    const label = reportReasonLabel(savedReason ?? reportReason);
    return (
      <View style={styles.reported}>
        <Text style={[styles.reportedTitle, { color: Colors.foreground }]}>Reported</Text>
        <Text style={[styles.reportedBody, { color: Colors.muted }]}>
          {label ? `${label}. ` : ''}Our team is reviewing it. A report does not refund automatically.
        </Text>
      </View>
    );
  }

  if (!windowOpen) return null;

  async function submit() {
    if (!reason) return;
    const trimmed = notes.trim();
    if (trimmed.length > REPORT_NOTES_MAX) {
      setError(friendlyError('notes_too_long').hint ?? 'Notes can be up to 1000 characters.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await reportsApi.report(purchaseId, { reason, notes: trimmed || undefined });
      setSavedReason(reason);
      setReported(true);
      setOpen(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'already_reported') {
        setSavedReason(reason);
        setReported(true);
        setOpen(false);
        return;
      }
      // Route missing, or the reports table is not migrated yet.
      if (e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 500) && e.code !== 'purchase_not_found') {
        setHidden(true);
        setOpen(false);
        return;
      }
      const code = e instanceof ApiError ? e.code : null;
      const friendly = friendlyError(code);
      setError(friendly.hint ?? friendly.title);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)} activeOpacity={0.7} accessibilityRole="button">
        <Text style={[styles.link, { color: Colors.muted }]}>Report a problem</Text>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <Pressable style={[styles.sheet, { backgroundColor: Colors.panel, borderColor: Colors.border }]} onPress={() => {}}>
              <View style={[styles.grip, { backgroundColor: Colors.border }]} />
              <Text style={[styles.title, { color: Colors.foreground }]}>Report a problem</Text>
              <Text style={[styles.notice, { color: Colors.text }]}>
                A report does not refund automatically. Our team reviews it.
              </Text>
              <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
                {PURCHASE_REPORT_REASONS.map((item) => {
                  const active = reason === item.code;
                  return (
                    <TouchableOpacity
                      key={item.code}
                      onPress={() => setReason(item.code)}
                      activeOpacity={0.8}
                      style={[
                        styles.reason,
                        { borderColor: active ? Colors.accent : Colors.border, backgroundColor: Colors.panel2 },
                      ]}
                    >
                      <Text style={{ color: active ? Colors.foreground : Colors.text, fontSize: FontSize.sm, fontWeight: active ? '700' : '500' }}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <Text style={[styles.notesLabel, { color: Colors.muted }]}>Notes (optional)</Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Anything else we should know"
                  placeholderTextColor={Colors.placeholder}
                  multiline
                  maxLength={REPORT_NOTES_MAX}
                  style={[styles.notes, { color: Colors.foreground, borderColor: Colors.border, backgroundColor: Colors.panel2 }]}
                />
                {error ? <Text style={{ color: Colors.danger, fontSize: FontSize.xs, marginTop: 8 }}>{error}</Text> : null}
              </ScrollView>
              <TouchableOpacity
                onPress={submit}
                disabled={!reason || submitting}
                activeOpacity={0.85}
                style={[styles.submit, { backgroundColor: Colors.accent, opacity: !reason || submitting ? 0.5 : 1 }]}
              >
                <Text style={styles.submitText}>{submitting ? 'Sending…' : 'Send report'}</Text>
              </TouchableOpacity>
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>
    </>
  );
}

function withinReportWindow(purchasedAt?: string | null): boolean {
  if (!purchasedAt) return true;
  const start = new Date(purchasedAt).getTime();
  if (!Number.isFinite(start)) return true;
  return Date.now() <= start + WINDOW_MS;
}

const styles = StyleSheet.create({
  link: {
    fontSize: FontSize.xs,
    textAlign: 'center',
    textDecorationLine: 'underline',
    paddingVertical: 8,
  },
  reported: { alignItems: 'center', paddingVertical: 6, gap: 2 },
  reportedTitle: { fontSize: FontSize.sm, fontWeight: '800' },
  reportedBody: { fontSize: FontSize.xs, textAlign: 'center', lineHeight: 16 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingTop: 10,
    paddingBottom: 24,
  },
  grip: { alignSelf: 'center', width: 42, height: 4, borderRadius: 2, marginBottom: 12 },
  title: { fontSize: FontSize.md, fontWeight: '800' },
  notice: { fontSize: FontSize.sm, lineHeight: 20, marginTop: 6, marginBottom: 12 },
  reason: { borderWidth: 1, borderRadius: Radius.md, paddingVertical: 12, paddingHorizontal: 12, marginBottom: 8 },
  notesLabel: { fontSize: FontSize.xs, fontWeight: '700', marginTop: 4, marginBottom: 6 },
  notes: {
    minHeight: 84,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: FontSize.sm,
    textAlignVertical: 'top',
  },
  submit: { marginTop: 14, borderRadius: Radius.md, paddingVertical: 13, alignItems: 'center' },
  submitText: { color: '#ffffff', fontWeight: '800', fontSize: FontSize.sm },
});
