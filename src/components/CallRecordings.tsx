/**
 * Call recordings on a purchased lead. Play / pause / seek via expo-av.
 * Audio streams through the backend proxy (Twilio URLs never reach the app).
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, LayoutChangeEvent } from 'react-native';
import { Audio } from 'expo-av';
import { Colors, FontSize } from '@/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { supabase } from '@/lib/supabase';
import { BASE, leadsApi, type LeadRecording } from '@/lib/api';
import { nabbitAlert } from '@/components/NabbitModal';

function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function directionLabel(direction: LeadRecording['direction']): string {
  if (direction === 'callback') return 'Customer called back';
  if (direction === 'outbound') return 'You called the customer';
  return 'Call';
}

function resolveAudioUri(audioUrl: string, callId: string): string {
  if (audioUrl.startsWith('http://') || audioUrl.startsWith('https://')) return audioUrl;
  if (audioUrl.startsWith('/')) return `${BASE}${audioUrl}`;
  return `${BASE}/api/call/recording?callId=${encodeURIComponent(callId)}`;
}

export function CallRecordings({
  purchaseId,
  leadId,
}: {
  purchaseId: string;
  leadId: string;
}) {
  useTheme();
  const [recordings, setRecordings] = useState<LeadRecording[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [trackWidth, setTrackWidth] = useState(0);
  const soundRef = useRef<Audio.Sound | null>(null);

  useEffect(() => () => { soundRef.current?.unloadAsync().catch(() => {}); }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const data = await leadsApi.getRecordings({ leadId, purchaseId });
        if (alive) setRecordings(data.recordings ?? []);
      } catch {
        try {
          const calls = await leadsApi.getCalls(purchaseId);
          if (!alive) return;
          setRecordings(
            calls
              .filter((c) => c.has_recording)
              .map((c) => ({
                call_id: c.id,
                status: c.status,
                duration_seconds: c.duration_seconds,
                started_at: c.started_at,
                ended_at: c.ended_at,
                direction: 'unknown' as const,
                audio_url: `/api/call/recording?callId=${encodeURIComponent(c.id)}`,
                expires_at: null,
                transcript: c.analysis?.transcript ?? null,
              })),
          );
        } catch { /* next poll retries */ }
      }
    }
    load();
    const timer = setInterval(load, 8000);
    return () => { alive = false; clearInterval(timer); };
  }, [purchaseId, leadId]);

  async function unload() {
    await soundRef.current?.unloadAsync().catch(() => {});
    soundRef.current = null;
    setPlaying(false);
    setActiveId(null);
    setPositionMs(0);
    setDurationMs(0);
  }

  async function toggle(rec: LeadRecording) {
    try {
      if (activeId === rec.call_id && soundRef.current) {
        const status = await soundRef.current.getStatusAsync();
        if (status.isLoaded && status.isPlaying) {
          await soundRef.current.pauseAsync();
          setPlaying(false);
        } else {
          await soundRef.current.playAsync();
          setPlaying(true);
        }
        return;
      }

      setLoadingId(rec.call_id);
      await unload();

      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) { setLoadingId(null); return; }

      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      const { sound } = await Audio.Sound.createAsync(
        {
          uri: resolveAudioUri(rec.audio_url, rec.call_id),
          headers: { Authorization: `Bearer ${token}` },
        },
        { shouldPlay: true },
      );
      soundRef.current = sound;
      setActiveId(rec.call_id);
      setPlaying(true);
      sound.setOnPlaybackStatusUpdate((st) => {
        if (!st.isLoaded) return;
        setPositionMs(st.positionMillis ?? 0);
        setDurationMs(st.durationMillis ?? 0);
        setPlaying(!!st.isPlaying);
        if (st.didJustFinish) {
          setPlaying(false);
          setPositionMs(st.durationMillis ?? 0);
        }
      });
    } catch {
      nabbitAlert('Playback Error', 'Could not play the recording. Try again.');
    } finally {
      setLoadingId(null);
    }
  }

  async function seek(rec: LeadRecording, locationX: number) {
    if (activeId !== rec.call_id || !soundRef.current || trackWidth <= 0 || durationMs <= 0) return;
    const ratio = Math.min(1, Math.max(0, locationX / trackWidth));
    const next = Math.round(ratio * durationMs);
    try {
      await soundRef.current.setPositionAsync(next);
      setPositionMs(next);
    } catch { /* ignore seek errors */ }
  }

  if (recordings.length === 0) return null;

  return (
    <View style={{
      backgroundColor: Colors.panel,
      borderRadius: 16,
      padding: 16,
      marginTop: 12,
      shadowColor: Colors.glowColor,
    }}>
      <Text style={{ fontSize: FontSize.md, fontWeight: '700', color: Colors.foreground }}>
        Call recordings
      </Text>
      <Text style={{ fontSize: FontSize.xs, color: Colors.muted, marginTop: 4, marginBottom: 8 }}>
        Replay a call with the customer, for example to re-check the street name.
      </Text>
      {recordings.map((rec) => {
        const isActive = activeId === rec.call_id;
        const progress = isActive && durationMs > 0 ? positionMs / durationMs : 0;
        return (
          <View
            key={rec.call_id}
            style={{
              borderWidth: 1,
              borderColor: 'rgba(148,163,184,0.25)',
              borderRadius: 10,
              padding: 10,
              marginTop: 8,
              gap: 8,
            }}
          >
            <Text style={{ fontSize: FontSize.sm, fontWeight: '600', color: Colors.foreground }}>
              {new Date(rec.started_at).toLocaleString('en-US', {
                month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
              })}
            </Text>
            <Text style={{ fontSize: FontSize.xs, color: Colors.muted }}>
              {directionLabel(rec.direction)}
              {rec.duration_seconds != null
                ? ` · ${Math.floor(rec.duration_seconds / 60)}:${String(rec.duration_seconds % 60).padStart(2, '0')}`
                : ''}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable onPress={() => toggle(rec)} hitSlop={8}>
                <Text style={{ fontSize: FontSize.sm, fontWeight: '700', color: Colors.accent }}>
                  {loadingId === rec.call_id
                    ? 'Loading…'
                    : isActive && playing
                      ? 'Pause'
                      : 'Play'}
                </Text>
              </Pressable>
              <Text style={{ fontSize: FontSize.xs, color: Colors.muted, fontVariant: ['tabular-nums'] }}>
                {isActive ? `${formatClock(positionMs)} / ${formatClock(durationMs)}` : '0:00'}
              </Text>
            </View>
            <Pressable
              onLayout={(e: LayoutChangeEvent) => {
                setTrackWidth(e.nativeEvent.layout.width);
              }}
              onPress={(e) => seek(rec, e.nativeEvent.locationX)}
              style={{
                height: 18,
                justifyContent: 'center',
              }}
            >
              <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(148,163,184,0.35)' }}>
                <View
                  style={{
                    height: 4,
                    borderRadius: 2,
                    width: `${Math.round(progress * 100)}%`,
                    backgroundColor: Colors.accent,
                  }}
                />
              </View>
            </Pressable>
            {rec.transcript ? (
              <View>
                <Text style={{ fontSize: FontSize.xs, fontWeight: '700', color: Colors.foreground, marginBottom: 4 }}>
                  Transcript
                </Text>
                <Text style={{ fontSize: FontSize.xs, color: Colors.muted, lineHeight: 18 }}>
                  {rec.transcript}
                </Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
