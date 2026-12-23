/**
 * rateApp — "Rate This App" support.
 *
 *  • requestNativeReview() — Apple/Google in-app rating popup when the OS allows
 *    it. TestFlight reports the native API as unavailable, so this falls back to
 *    the live store page.
 *  • openAppStoreReview() — opens the LIVE public listing over https. Never uses
 *    the unpublished test App Store id, and never opens a bare itms-apps URL.
 *  • maybePromptForReview() — a gentle one-time soft-ask a few days into use.
 */
import { Platform, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as StoreReview from 'expo-store-review';
import { nabbitAlert } from '@/components/NabbitModal';

const LIVE_IOS_APP_ID = '6768565789';
const LIVE_ANDROID_PACKAGE = 'com.leadco.marketplace';

const FIRST_LAUNCH_KEY  = 'nb_first_launch_at';
const RATE_PROMPTED_KEY = 'nb_rate_prompted_v1';
const PROMPT_AFTER_DAYS = 3;

function liveIosAppId(): string {
  const configured = Constants.expoConfig?.extra?.iosAppStoreId;
  return typeof configured === 'string' && configured === LIVE_IOS_APP_ID ? configured : LIVE_IOS_APP_ID;
}

function liveAndroidPackage(): string | null {
  const configured = Constants.expoConfig?.extra?.androidPackage;
  if (typeof configured === 'string' && configured.trim()) return configured.trim();
  return LIVE_ANDROID_PACKAGE;
}

/** https listing only. The test App Store id is never used. */
export function liveStoreReviewUrl(): string | null {
  if (Platform.OS === 'ios') {
    return `https://apps.apple.com/app/id${liveIosAppId()}?action=write-review`;
  }
  if (Platform.OS === 'android') {
    const pkg = liveAndroidPackage();
    return pkg ? `https://play.google.com/store/apps/details?id=${pkg}` : null;
  }
  return null;
}

export function canShowRateRow(): boolean {
  return liveStoreReviewUrl() != null;
}

/** Open the live store listing in the browser / store app via https. */
export async function openAppStoreReview(): Promise<void> {
  const url = liveStoreReviewUrl();
  if (!url) return;
  try {
    await Linking.openURL(url);
  } catch { /* give up quietly */ }
}

/**
 * Native in-app review when the OS can show it. On TestFlight,
 * StoreReview.isAvailableAsync() is false, so this opens the live listing.
 */
export async function requestNativeReview(): Promise<void> {
  try {
    if ((await StoreReview.isAvailableAsync()) && (await StoreReview.hasAction())) {
      await StoreReview.requestReview();
      return;
    }
  } catch { /* fall through to the store link */ }
  await openAppStoreReview();
}

/** One-time soft-ask a few days in. Safe to call on every app launch. */
export async function maybePromptForReview(): Promise<void> {
  try {
    if (await AsyncStorage.getItem(RATE_PROMPTED_KEY)) return;

    const first = await AsyncStorage.getItem(FIRST_LAUNCH_KEY);
    if (!first) {
      await AsyncStorage.setItem(FIRST_LAUNCH_KEY, String(Date.now()));
      return;
    }

    const ageDays = (Date.now() - Number(first)) / 86_400_000;
    if (!isFinite(ageDays) || ageDays < PROMPT_AFTER_DAYS) return;

    nabbitAlert(
      'Enjoying Nabbit?',
      'If the app has been helpful, a quick rating means a lot — and helps other pros find us.',
      [
        {
          text: 'Not now',
          style: 'cancel',
          onPress: () => { AsyncStorage.setItem(RATE_PROMPTED_KEY, '1').catch(() => {}); },
        },
        {
          text: 'Rate Nabbit',
          onPress: () => {
            AsyncStorage.setItem(RATE_PROMPTED_KEY, '1').catch(() => {});
            requestNativeReview();
          },
        },
      ],
    );
  } catch { /* a rating prompt must never interfere with using the app */ }
}
