import React, { useEffect, useRef } from 'react';
import { Platform, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { StripeProvider } from '@stripe/stripe-react-native';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { PUSH_TOKEN_STORAGE_KEY } from '@/lib/pushToken';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { NabbitModalHost } from '@/components/NabbitModal';
import { AppNavigator, navigationRef } from '@/navigation/AppNavigator';
import { pushApi } from '@/lib/api';
import { notificationEvents } from '@/lib/notificationEvents';
import * as Sentry from '@sentry/react-native';

// ── Error monitoring (Sentry) ──────────────────────────────────────────────
// Mobile crashes + JS errors flow into the SAME Sentry project as the web app,
// so they land in one issues feed and reuse the same email/SMS alerts. The
// LIVE app tags events "production" (fires alerts); the TEST app tags "staging"
// (no alerts). DSN is the public client key — safe to ship.
const SENTRY_DSN =
  'https://7b28687e562514d84e41d5bd6b3e5f41@o4512004134797312.ingest.us.sentry.io/4512004202299392';
const SENTRY_ENV = String(Constants.expoConfig?.extra?.apiBaseUrl ?? '').includes('test.')
  ? 'staging'
  : 'production';
Sentry.init({
  dsn: SENTRY_DSN,
  environment: SENTRY_ENV,
  tracesSampleRate: 0.1,
  sendDefaultPii: false,
  // Don't report expected network blips as crashes.
  ignoreErrors: ['Network request failed', 'AbortError'],
  // Drop iOS "WatchdogTermination" reports. The SDK never actually witnesses
  // the kill — it INFERS it on the next launch when the prior session ended for
  // an unattributable reason (force-quit, beta OS, reboot…), so it's heavily
  // false-positive. We saw one on iOS 27 beta / an old build with no real stack.
  // Real JS/native crashes still report; only this inferred class is dropped.
  // ⚠ If a genuine launch-hang/OOM pattern ever appears (many events across the
  // CURRENT build + real devices), remove this filter to see them again.
  beforeSend(event) {
    const isWatchdog = event.exception?.values?.some(
      (v) => v?.mechanism?.type === 'watchdog_termination' || v?.type === 'WatchdogTermination',
    );
    return isWatchdog ? null : event;
  },
});

SplashScreen.preventAutoHideAsync();

// Handle incoming notifications while app is foregrounded
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge:  true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function registerForPushNotifications(userId: string): Promise<void> {
  try {
    await registerForPushNotificationsInner(userId);
  } catch (e: any) {
    // Guard the WHOLE flow: on Mac Catalyst (and any device where the OS
    // disallows notifications) Notifications.getPermissionsAsync/
    // requestPermissionsAsync REJECT with "Notifications are not allowed for
    // this application" (UNErrorDomain Code=1). This function is called
    // fire-and-forget from PushRegistrar, so an un-caught reject here becomes
    // an UNHANDLED promise rejection → Sentry pages on a benign, expected
    // no-notifications environment. Swallow to a log; there's simply no push
    // token to register on such a device.
    console.log('[push] Registration skipped/failed:', e?.message ?? String(e));
  }
}

async function registerForPushNotificationsInner(userId: string): Promise<void> {
  if (!Device.isDevice) return; // simulators can't receive push notifications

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

  // Android requires a notification channel — one per selectable alert sound
  // (Android bakes the sound into the channel, so the push's channelId chooses it).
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

  // Get the Expo push token for this device
  // Try both locations where EAS stores the project ID
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;

  if (!projectId) {
    console.warn('[push] No EAS projectId in app config — cannot get push token');
    return;
  }

  // Retry up to 3 times with exponential backoff — Expo's token service can
  // be temporarily unreachable at startup (503/timeout) if the network isn't
  // fully ready yet.  We log silently and retry rather than alarming the user.
  let expoToken: string | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await Notifications.getExpoPushTokenAsync({ projectId });
      expoToken = result.data;
      console.log('[push] Got token:', expoToken.slice(0, 40) + '…');
      break;
    } catch (e: any) {
      console.warn(`[push] Token fetch attempt ${attempt}/3 failed:`, e?.message ?? String(e));
      if (attempt < 3) {
        // Wait 3s then 6s before retrying
        await new Promise(r => setTimeout(r, attempt * 3_000));
      }
    }
  }

  if (!expoToken) {
    // All retries exhausted — token will be re-attempted next time the user
    // opens the app (AppState foreground listener in PushRegistrar).
    console.error('[push] Could not get Expo push token after 3 attempts — will retry on next app open');
    return;
  }

  // Save via the API endpoint (service role) so RLS can never silently drop the write.
  // This updates both push_subscriptions AND profiles.expo_push_token, ensuring
  // all server-side notification paths (dispatch, signal notify, lead-sold notify)
  // can find this token with a direct column lookup.
  try {
    await pushApi.register(expoToken, Platform.OS);
    // Remember this device's token so sign-out can unregister it (see AuthContext).
    AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, expoToken).catch(() => {});
    console.log('[push] Token saved ✅ for user', userId);
  } catch (e: any) {
    console.error('[push] Failed to save token via API:', e?.message ?? String(e));
  }
}

// Inner component that has access to auth context.
// Runs on every login / token refresh — safe to run multiple times
// since Supabase upsert is idempotent.
function PushRegistrar() {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  useEffect(() => {
    if (!userId) return;

    // Initial registration attempt
    registerForPushNotifications(userId);

    // Re-attempt whenever the app comes back to the foreground — this handles
    // the case where the first attempt failed (e.g. network not ready at startup)
    // and the user hasn't logged out since.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && userIdRef.current) {
        registerForPushNotifications(userIdRef.current);
      }
    });
    return () => sub.remove();
  }, [userId]);

  return null;
}

/**
 * Listens for the user tapping a push notification.
 *
 * Two paths:
 * 1. getLastNotificationResponseAsync() — catches the notification that
 *    launched/foregrounded the app from background or cold-start. This must
 *    be checked on mount because the response may have arrived before the
 *    addNotificationResponseReceivedListener was registered.
 * 2. addNotificationResponseReceivedListener — catches taps on banners that
 *    appear while the app is already in the foreground.
 *
 * Both paths emit the leadId via notificationEvents so LiveFeedScreen can
 * highlight the card without relying on React Navigation route params.
 */
function PushResponseHandler() {
  useEffect(() => {
    function handleResponse(response: Notifications.NotificationResponse | null) {
      if (!response) return;
      const data       = response.notification.request.content.data as Record<string, unknown>;
      const type       = data?.type       as string | undefined;
      const leadId     = data?.leadId     as string | undefined;
      const purchaseId = data?.purchaseId as string | undefined;

      const tryNavigate = (fn: () => void) => {
        if (navigationRef.current?.isReady()) {
          fn();
        } else {
          setTimeout(() => tryNavigate(fn), 200);
        }
      };

      // ── Provider: their submitted lead was purchased ───────────────────────
      if (type === 'lead_sold') {
        tryNavigate(() => {
          (navigationRef.current as any)?.navigate('MySubmissions');
        });
        return;
      }

      // ── Provider: legacy signal push → the Messages inbox (signals retired) ─
      if (type === 'lead_signal') {
        tryNavigate(() => {
          (navigationRef.current as any)?.navigate('Messages');
        });
        return;
      }

      // ── Buyer: provider responded to their signal ──────────────────────────
      if (type === 'lead_signal_response' && leadId) {
        tryNavigate(() => {
          // First navigate to My Leads tab so it's in the stack…
          (navigationRef.current as any)?.navigate('MainTabs', { screen: 'Buy' });
          // …then push LeadDetail on top (100 ms delay so BuyerTabs settles first)
          setTimeout(() => {
            (navigationRef.current as any)?.navigate('LeadDetail', {
              leadId,
              purchaseId,
            });
          }, 100);
        });
        return;
      }

      // ── Admin announcement (broadcast) → open the Announcements inbox ──────
      // Broadcast pushes carry a broadcastId (+ screen "Announcements"). Without
      // this, they fell through to the default and the app just showed the Live
      // Feed — so users never reached the page where they claim a promo credit.
      if (data?.broadcastId || data?.screen === 'Announcements') {
        tryNavigate(() => {
          navigationRef.current!.navigate('Announcements' as never);
        });
        return;
      }

      // ── Reachability chat (per-lead tap-only chips) ───────────────────────
      // Provider → open the lead's thread in the Messages tab; buyer → open the
      // lead detail (the ReachChat lives there, mirroring lead_signal_response).
      if (type === 'reach_chat' && leadId) {
        const role = data?.role as string | undefined;
        if (role === 'provider') {
          tryNavigate(() => {
            (navigationRef.current as any)?.navigate('Messages', {
              screen: 'ReachChat',
              params: { leadId },
            });
          });
        } else {
          tryNavigate(() => {
            (navigationRef.current as any)?.navigate('MainTabs', { screen: 'Buy' });
            setTimeout(() => {
              (navigationRef.current as any)?.navigate('LeadDetail', { leadId, purchaseId });
            }, 100);
          });
        }
        return;
      }

      // ── Default: new lead notification → highlight card in Live Feed ───────
      if (!leadId) return;

      // Emit first — LiveFeedScreen subscription or useFocusEffect will pick it up.
      notificationEvents.emit(leadId);

      // Navigate to ensure the LiveFeed tab is visible.
      tryNavigate(() => {
        (navigationRef.current as any)?.navigate('MainTabs', { screen: 'Buy' });
      });
    }

    // Path 1 — app opened/foregrounded BY tapping a notification (background / cold-start).
    // This is the most common case: user is not in the app, taps the notification banner.
    Notifications.getLastNotificationResponseAsync().then(handleResponse);

    // Path 2 — notification banner tapped while app is already in the foreground.
    const subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);
    return () => subscription.remove();
  }, []);

  return null;
}

// Stripe publishable key (public — safe to ship). Set app.json →
// extra.stripePublishableKey to your pk_test_… / pk_live_… value.
const STRIPE_PK = (Constants.expoConfig?.extra?.stripePublishableKey as string) ?? '';
const STRIPE_MERCHANT_ID = (Constants.expoConfig?.extra?.stripeMerchantId as string) ?? 'merchant.com.leadco.marketplace';

function App() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <StripeProvider publishableKey={STRIPE_PK} merchantIdentifier={STRIPE_MERCHANT_ID}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <StatusBar style="auto" />
            <PushRegistrar />
            <PushResponseHandler />
            <AppNavigator />
            <NabbitModalHost />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </StripeProvider>
  );
}

// Wrap the root so Sentry can capture render errors + attach navigation context.
export default Sentry.wrap(App);
