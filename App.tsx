import React, { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { StripeProvider } from '@stripe/stripe-react-native';
import { StripeRedirectHandler } from '@/components/StripeRedirectHandler';
import { appScheme, configuredStripePublishableKey, ensureStripe } from '@/lib/stripePay';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { NabbitModalHost } from '@/components/NabbitModal';
import { AppNavigator, navigationRef } from '@/navigation/AppNavigator';
import { profileApi } from '@/lib/api';
import { registerForPushNotifications } from '@/lib/pushRegister';
import { isAccountHeld, noteAccountHoldError, setAccountHeld, subscribeAccountHold } from '@/lib/accountHold';
import { AccountHoldScreen } from '@/screens/shared/AccountHoldScreen';
import { VersionGate } from '@/components/VersionGate';
import { whenVersionGateAllowsNavigation } from '@/lib/versionGateState';
import { isWalletDeepLink } from '@/lib/walletDeepLink';
import { notificationEvents } from '@/lib/notificationEvents';
import { trackLeadEngagement } from '@/lib/leadEngagement';
import {
  flushPendingCallReminder,
  isCallReminderNotification,
  parseCallReminderTarget,
  queueCallReminder,
  setCallReminderSignedIn,
} from '@/lib/callReminder';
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
  const { session, loading } = useAuth();
  const sessionRef = useRef(session);
  const loadingRef = useRef(loading);
  sessionRef.current = session;
  loadingRef.current = loading;

  useEffect(() => {
    setCallReminderSignedIn(!!session && !loading);
  }, [session, loading]);

  useEffect(() => {
    function handleResponse(response: Notifications.NotificationResponse | null) {
      if (!response) return;
      const content    = response.notification.request.content;
      const data       = (content.data ?? {}) as Record<string, unknown>;
      const type       = data?.type       as string | undefined;
      const leadId     = data?.leadId     as string | undefined;
      const purchaseId = data?.purchaseId as string | undefined;
      const title      = typeof content.title === 'string' ? content.title : '';

      const tryNavigate = (fn: () => void) => {
        whenVersionGateAllowsNavigation(() => {
          if (navigationRef.current?.isReady()) {
            fn();
          } else {
            setTimeout(() => tryNavigate(fn), 200);
          }
        });
      };

      // Win-back push: open the wallet or a lead after the version gate allows it.
      if (type === 'winback') {
        const url = typeof data?.url === 'string' ? data.url : '';
        tryNavigate(() => openWinbackUrl(url));
        return;
      }

      // Call reminder: open this purchased lead (phone + call button).
      if (isCallReminderNotification(data, title)) {
        queueCallReminder(
          parseCallReminderTarget(data),
          response.notification.request.identifier,
        );
        tryNavigate(() => {
          setCallReminderSignedIn(!!sessionRef.current && !loadingRef.current);
          void flushPendingCallReminder();
        });
        return;
      }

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

      trackLeadEngagement(leadId, 'alert_opened', { source: 'mobile_push' });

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

// Stripe publishable key (public — safe to ship). Injected at EAS build time
// from STRIPE_PUBLISHABLE_KEY (live) or TEST_STRIPE_PUBLISHABLE_KEY (test).
const STRIPE_PK = configuredStripePublishableKey();
const STRIPE_MERCHANT_ID = (Constants.expoConfig?.extra?.stripeMerchantId as string) ?? 'merchant.com.leadco.marketplace';

async function recheckAccountHold() {
  if (!isAccountHeld()) return;
  try {
    await profileApi.get();
    setAccountHeld(false);
  } catch (e) {
    noteAccountHoldError(e);
  }
}

function openWinbackUrl(url: string) {
  const nav = navigationRef.current as any;
  if (!nav) return;
  const raw = url.trim();
  const lower = raw.toLowerCase();
  if (isWalletDeepLink(raw) || lower === 'wallet' || lower === '/wallet') {
    nav.navigate('MainTabs', { screen: 'Wallet' });
    return;
  }
  const leadMatch = raw.match(/(?:lead|leads)\/([A-Za-z0-9-]+)/i)
    ?? raw.match(/[?&]leadId=([A-Za-z0-9-]+)/i);
  const purchaseMatch = raw.match(/[?&]purchaseId=([A-Za-z0-9-]+)/i);
  if (leadMatch?.[1]) {
    nav.navigate('MainTabs', { screen: 'Buy' });
    setTimeout(() => {
      nav.navigate('LeadDetail', { leadId: leadMatch[1], purchaseId: purchaseMatch?.[1] });
    }, 100);
    return;
  }
  nav.navigate('MainTabs', { screen: 'Buy' });
}

function HeldOrApp() {
  const [held, setHeld] = React.useState(isAccountHeld());
  React.useEffect(() => subscribeAccountHold(setHeld), []);
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') recheckAccountHold();
    });
    return () => sub.remove();
  }, []);
  if (held) return <AccountHoldScreen />;
  return (
    <>
      <PushRegistrar />
      <PushResponseHandler />
      <AppNavigator />
    </>
  );
}

function App() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    // StripeProvider skips native init when the publishable key is blank.
    // Initialize here when the build has a key so Google Pay / PaymentSheet
    // cannot race PaymentConfiguration on Android.
    void ensureStripe(STRIPE_PK);
  }, []);

  return (
    <StripeProvider
      publishableKey={STRIPE_PK}
      merchantIdentifier={STRIPE_MERCHANT_ID}
      urlScheme={appScheme()}
      setReturnUrlSchemeOnAndroid
    >
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <StatusBar style="auto" />
            <StripeRedirectHandler />
            <VersionGate>
              <HeldOrApp />
            </VersionGate>
            <NabbitModalHost />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </StripeProvider>
  );
}

// Wrap the root so Sentry can capture render errors + attach navigation context.
export default Sentry.wrap(App);
