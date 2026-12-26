import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  RatingThumb,
  THUMBS_DOWN_REASONS,
  THUMBS_UP_REASONS,
} from '@/lib/api';
import { buyerApi } from '@/api/buyer';
import { ApiError } from '@/api/client';
import { Colors, FontSize, Radius, Shadow, Spacing } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { friendlyError } from '@/lib/friendlyError';
import {
  JobOutcome,
  outcomeLabel,
  clearJobOutcome,
  readJobOutcome,
  writeJobOutcome,
} from '@/lib/jobOutcomes';
import { formatMoney } from '@/lib/money';

export function JobResultCard({
  purchaseId,
  paidCents,
  isFreeLead = false,
  initialOutcome,
  initialRevenueCents,
}: {
  purchaseId: string;
  paidCents: number;
  isFreeLead?: boolean;
  initialOutcome?: JobOutcome | null;
  initialRevenueCents?: number | null;
}) {
  useTheme();
  const [outcome, setOutcome] = useState<JobOutcome | null>(initialOutcome ?? null);
  const [earn, setEarn] = useState(
    initialRevenueCents != null ? (initialRevenueCents / 100).toFixed(2) : '',
  );
  const [thumb, setThumb] = useState<RatingThumb | null>(null);
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [editing, setEditing] = useState(!initialOutcome);
  const [saved, setSaved] = useState(!!initialOutcome);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const pop = useRef(new Animated.Value(initialOutcome ? 1 : 0)).current;

  useEffect(() => {
    let alive = true;
    readJobOutcome(purchaseId).then((row) => {
      if (!alive) return;
      if (row?.cleared) {
        setOutcome(null);
        setEarn('');
        setThumb(null);
        setReasonCode(null);
        setSaved(false);
        setEditing(true);
        pop.setValue(0);
        return;
      }
      if (row?.ratingThumb) setThumb(row.ratingThumb);
      if (row?.reasonCode) setReasonCode(row.reasonCode);
      if (initialOutcome === 'won' || initialOutcome === 'lost') {
        setOutcome(initialOutcome);
        setEarn(initialRevenueCents != null ? (initialRevenueCents / 100).toFixed(2) : '');
        setSaved(true);
        setEditing(false);
        pop.setValue(1);
        return;
      }
      if (!row || (row.outcome !== 'won' && row.outcome !== 'lost')) return;
      setOutcome(row.outcome);
      setEarn(row.revenueCents != null ? (row.revenueCents / 100).toFixed(2) : '');
      setSaved(true);
      setEditing(false);
      pop.setValue(1);
    });
    return () => { alive = false; };
  }, [purchaseId, pop, initialOutcome, initialRevenueCents]);

  const reasons = thumb === 'up' ? THUMBS_UP_REASONS : thumb === 'down' ? THUMBS_DOWN_REASONS : [];
  const revenueCents = outcome === 'won' ? parseEarn(earn) : null;
  const clearing = saved && !outcome && !thumb && !reasonCode;
  const canSubmit = clearing || (!!outcome && (!thumb || !!reasonCode));

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      if (clearing) {
        try {
          await buyerApi.clearOutcome(purchaseId);
        } catch (e) {
          // DELETE is not on staging yet. Keep the local clear so the card and My Leads badge reset.
          if (!(e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 500))) throw e;
        }
        await clearJobOutcome(purchaseId);
        setOutcome(null);
        setEarn('');
        setThumb(null);
        setReasonCode(null);
        setSaved(false);
        setEditing(true);
        setJustSaved(false);
        return;
      }
      if (!outcome) return;
      const rating = thumb && reasonCode ? { thumb, reasonCode } : undefined;
      try {
        const savedResult = await buyerApi.markOutcome(purchaseId, {
          outcome,
          ...(outcome === 'won' && revenueCents != null ? { revenueCents } : {}),
          rating,
        });
        // already_rated still saves the outcome. Keep the existing rating and do not show an error.
        if (savedResult?.job_outcome === 'won' || savedResult?.job_outcome === 'lost') {
          setOutcome(savedResult.job_outcome);
          if (savedResult.job_outcome === 'won' && savedResult.job_revenue_cents != null) {
            setEarn((savedResult.job_revenue_cents / 100).toFixed(2));
          }
        }
      } catch (e) {
        // Route missing, or the test DB migration is not applied yet.
        if (!(e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 500))) throw e;
      }
      await writeJobOutcome(purchaseId, {
        outcome,
        revenueCents: outcome === 'won' ? revenueCents : null,
        ratingThumb: thumb,
        reasonCode,
      });
      setSaved(true);
      setEditing(false);
      setJustSaved(true);
      pop.setValue(0);
      Animated.spring(pop, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }).start();
    } catch (e: any) {
      const code = e?.code ?? e?.message;
      const friendly = friendlyError(code);
      setError(friendly.hint ?? friendly.title);
    } finally {
      setSubmitting(false);
    }
  }

  if (saved && !editing && outcome) {
    return (
      <View style={[styles.box, { backgroundColor: Colors.panel, borderColor: Colors.borderOrange, shadowColor: Colors.glowColor }]}>
        <Text style={[styles.kicker, { color: Colors.muted }]}>JOB RESULT</Text>
        <Text style={[styles.paidLine, { color: Colors.foreground }]}>
          {isFreeLead
            ? 'Free lead'
            : <>Paid {formatMoney(paidCents)} <Text style={{ color: Colors.muted, fontWeight: '600' }}>incl. fee</Text></>}
        </Text>
        <Animated.View style={{ transform: [{ scale: pop }], opacity: pop }}>
          <Text style={[styles.confirmTitle, { color: Colors.foreground }]}>
            {justSaved ? 'Saved' : outcomeLabel(outcome)}
          </Text>
          <Text style={[styles.confirmBody, { color: Colors.text }]}>
            {outcome === 'won' ? 'Closed the job' : "Didn't close"}
            {outcome === 'won' && revenueCents != null ? ` · ${formatMoney(revenueCents)} earned` : ''}
          </Text>
          <Text style={[styles.privateNote, { color: Colors.muted }]}>Only you can see what you earned.</Text>
        </Animated.View>
        <TouchableOpacity onPress={() => { setEditing(true); setJustSaved(false); }} activeOpacity={0.8}>
          <Text style={[styles.edit, { color: Colors.accent }]}>Edit result</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.box, { backgroundColor: Colors.panel, borderColor: Colors.border, shadowColor: Colors.glowColor }]}>
      <Text style={[styles.title, { color: Colors.foreground }]}>Mark job result</Text>
      <Text style={[styles.paidLine, { color: Colors.foreground }]}>
        {isFreeLead
          ? 'Free lead'
          : <>You paid {formatMoney(paidCents)} <Text style={{ color: Colors.muted, fontWeight: '600' }}>incl. fee</Text></>}
      </Text>
      <Text style={[styles.subtitle, { color: Colors.muted }]}>
        Tell us how this lead went. Your earnings stay private.
      </Text>

      <View style={styles.choiceRow}>
        <Choice
          label="Closed the job"
          active={outcome === 'won'}
          tone="good"
          onPress={() => {
            if (outcome === 'won') {
              setOutcome(null);
              setEarn('');
              return;
            }
            setOutcome('won');
          }}
        />
        <Choice
          label="Didn't close"
          active={outcome === 'lost'}
          tone="muted"
          onPress={() => {
            if (outcome === 'lost') {
              setOutcome(null);
              setEarn('');
              return;
            }
            setOutcome('lost');
            setEarn('');
          }}
        />
      </View>

      {outcome === 'won' && (
        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: Colors.foreground }]}>How much did you earn? ($)</Text>
          <TextInput
            value={earn}
            onChangeText={(t) => setEarn(t.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="Optional"
            placeholderTextColor={Colors.placeholder}
            style={[styles.input, { color: Colors.foreground, borderColor: Colors.border, backgroundColor: Colors.panel2 }]}
          />
          <Text style={[styles.privateNote, { color: Colors.muted }]}>Private — only you see this amount.</Text>
        </View>
      )}

      <Text style={[styles.fieldLabel, { color: Colors.foreground, marginTop: 4 }]}>Rate the lead provider</Text>
      <View style={styles.choiceRow}>
        <Choice
          label="Good Lead"
          active={thumb === 'up'}
          tone="good"
          onPress={() => {
            if (thumb === 'up') {
              setThumb(null);
              setReasonCode(null);
              return;
            }
            setThumb('up');
            setReasonCode(null);
          }}
        />
        <Choice
          label="Issue"
          active={thumb === 'down'}
          tone="bad"
          onPress={() => {
            if (thumb === 'down') {
              setThumb(null);
              setReasonCode(null);
              return;
            }
            setThumb('down');
            setReasonCode(null);
          }}
        />
      </View>

      {thumb && (
        <View style={{ gap: 6 }}>
          <Text style={[styles.privateNote, { color: Colors.muted }]}>Select a reason</Text>
          {reasons.map((r) => (
            <TouchableOpacity
              key={r.code}
              onPress={() => setReasonCode(reasonCode === r.code ? null : r.code)}
              style={[styles.reason, { borderColor: reasonCode === r.code ? Colors.accent : Colors.border, backgroundColor: Colors.panel2 }]}
              activeOpacity={0.8}
            >
              <Text style={{ color: reasonCode === r.code ? Colors.foreground : Colors.text, fontSize: FontSize.xs }}>{r.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {saved && !outcome && (thumb || reasonCode) ? (
        <Text style={[styles.privateNote, { color: Colors.muted }]}>Clear the rating too to remove this saved result.</Text>
      ) : null}

      {error ? <Text style={{ color: Colors.danger, fontSize: FontSize.xs }}>{error}</Text> : null}

      <TouchableOpacity
        onPress={submit}
        disabled={!canSubmit || submitting}
        activeOpacity={0.85}
        style={[styles.submit, { backgroundColor: Colors.accent, opacity: !canSubmit || submitting ? 0.5 : 1 }]}
      >
        <Text style={styles.submitText}>{submitting ? 'Saving…' : saved ? 'Update result' : 'Save result'}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Choice({
  label, active, tone, onPress,
}: {
  label: string;
  active: boolean;
  tone: 'good' | 'bad' | 'muted';
  onPress: () => void;
}) {
  const border = active
    ? tone === 'good' ? '#34d399' : tone === 'bad' ? Colors.danger : Colors.accent
    : Colors.border;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.choice, { borderColor: border, backgroundColor: active ? 'rgba(59,130,246,0.12)' : Colors.panel2 }]}
    >
      <Text style={{ color: active ? Colors.foreground : Colors.text, fontWeight: '700', fontSize: FontSize.xs, textAlign: 'center' }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function parseEarn(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const dollars = Number(trimmed);
  if (!Number.isFinite(dollars) || dollars < 0) return null;
  return Math.round(dollars * 100);
}

const styles = StyleSheet.create({
  box: {
    borderRadius: Radius.lg,
    borderWidth: 2,
    padding: Spacing.md,
    gap: Spacing.sm,
    ...Shadow.card,
  },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  paidLine: { fontSize: FontSize.sm, fontWeight: '800' },
  title: { fontSize: FontSize.sm, fontWeight: '800' },
  subtitle: { fontSize: FontSize.xs, lineHeight: 17, marginTop: -2 },
  choiceRow: { flexDirection: 'row', gap: Spacing.sm },
  choice: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  fieldLabel: { fontSize: FontSize.xs, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: FontSize.base,
    fontVariant: ['tabular-nums'],
  },
  privateNote: { fontSize: FontSize.xs, lineHeight: 16 },
  reason: { borderWidth: 1, borderRadius: Radius.md, paddingVertical: 8, paddingHorizontal: 10 },
  submit: { borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  submitText: { color: '#ffffff', fontWeight: '800', fontSize: FontSize.sm },
  confirmTitle: { fontSize: 22, fontWeight: '800' },
  confirmBody: { fontSize: FontSize.sm, marginTop: 4 },
  edit: { fontWeight: '700', fontSize: FontSize.sm, marginTop: 4 },
});
