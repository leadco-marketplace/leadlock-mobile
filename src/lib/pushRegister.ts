import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { PUSH_TOKEN_STORAGE_KEY } from '@/lib/pushToken';
import { pushApi } from '@/lib/api';

export async function registerForPushNotifications(userId: string): Promise<void> {
  try {
    await registerForPushNotificationsInner(userId);
  } catch (e: any) {
    console.log('[push] Registration skipped/failed:', e?.message ?? String(e));
  }
}

async function registerForPushNotificationsInner(userId: string): Promise<void> {
  if (!Device.isDevice) return;

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    console.log('[push] Permission not granted');
    return;
  }

  if (Platform.OS === 'android') {
    const base = {
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#f97316',
    };
    await Notifications.setNotificationChannelAsync('default', {
      ...base, name: 'Lead Alerts', sound: 'lead_alert.wav',
    });
    await Notifications.setNotificationChannelAsync('leads-emergency', {
      ...base, name: 'Lead Alerts — Emergency',
      vibrationPattern: [0, 400, 200, 400, 200, 400], sound: 'lead_emergency.wav',
    });
    await Notifications.setNotificationChannelAsync('leads-ping', {
      ...base, name: 'Lead Alerts — Ping', sound: 'lead_ping.wav',
    });
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;

  if (!projectId) {
    console.warn('[push] No EAS projectId in app config — cannot get push token');
    return;
  }

  let expoToken: string | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await Notifications.getExpoPushTokenAsync({ projectId });
      expoToken = result.data;
      break;
    } catch (e: any) {
      console.warn(`[push] Token fetch attempt ${attempt}/3 failed:`, e?.message ?? String(e));
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 3_000));
    }
  }

  if (!expoToken) {
    console.error('[push] Could not get Expo push token after 3 attempts — will retry on next app open');
    return;
  }

  try {
    await pushApi.register(expoToken, Platform.OS);
    AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, expoToken).catch(() => {});
    console.log('[push] Token saved for user', userId);
  } catch (e: any) {
    console.error('[push] Failed to save token via API:', e?.message ?? String(e));
  }
}
