import React, { useEffect, useRef, useMemo } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Linking } from 'react-native';
import { NavigationContainer, DefaultTheme, LinkingOptions, getStateFromPath } from '@react-navigation/native';
import { isWalletDeepLink } from '@/lib/walletDeepLink';
import {
  flushPendingCallReminder,
  isPurchasesDeepLink,
  queueCallReminderFromUrl,
} from '@/lib/callReminder';
import { whenVersionGateAllowsNavigation } from '@/lib/versionGateState';
import { appScheme, isStripeReturnUrl } from '@/lib/stripePay';
import { useAuth }            from '@/contexts/AuthContext';
import { AuthNavigator }      from './AuthNavigator';
import { MainNavigator }      from './MainNavigator';
import { AdminNavigator }     from './AdminNavigator';
import { OnboardingScreen }   from '@/screens/onboarding/OnboardingScreen';
import { WelcomeTour }        from '@/components/WelcomeTour';
import { maybePromptForReview } from '@/lib/rateApp';
import { useTheme } from '@/contexts/ThemeContext';
import { Colors, DarkColors, LightColors, InnerLightColors } from '@/theme';

/**
 * A ref to the NavigationContainer. Lives in its OWN module so AppNavigator and
 * WelcomeTour share ONE ref — otherwise the tour's navigate() calls a ref that
 * isn't attached to the container and silently do nothing (that's exactly why
 * "Replay Tutorial" appeared broken). Re-exported so App.tsx's existing
 * `import { navigationRef } from './AppNavigator'` keeps working unchanged.
 */
import { navigationRef } from './navigationRef';
export { navigationRef };

// NOTE: the NavigationContainer theme must be built LIVE from the active mode,
// NOT captured once at import from the mutable `Colors` default (which is dark).
// React Navigation uses theme.colors.card as the bottom tab bar's background and
// theme.colors.background as the scene background, so a frozen dark theme kept
// the tab bar navy in light/inner-light mode. buildNavTheme() derives it from the
// mode-specific palette; AppNavigator memoizes it on `mode`.
function buildNavTheme(mode: 'light' | 'dark' | 'inner-light') {
  const P = mode === 'light' ? LightColors : mode === 'inner-light' ? InnerLightColors : DarkColors;
  return {
    ...DefaultTheme,
    dark: mode !== 'light',
    colors: {
      ...DefaultTheme.colors,
      background:   P.bg,
      card:         P.panel,
      text:         P.foreground,
      border:       P.border,
      notification: P.orange,
      primary:      P.orange,
    },
  };
}

/**
 * Deep-link configuration.
 *
 * After a mobile payment completes, the website redirects to:
 *   leadco://my-leads   → buyer opens My Leads tab
 *   leadco://account    → buyer opens Account tab
 *   leadco://wallet     → buyer opens Wallet tab
 *   leadcotest://wallet → test app opens Wallet tab
 *   leadco://purchases/<purchaseId>     → purchased lead detail (call reminder)
 *   leadcotest://purchases/<purchaseId> → same on the test app
 *
 * React Navigation handles both cold-start and foreground URL events
 * automatically when a `linking` prop is passed to NavigationContainer.
 */
const linking: LinkingOptions<any> = {
  prefixes: [`${appScheme()}://`, 'leadco://', 'leadcotest://'],
  async getInitialURL() {
    const url = await Linking.getInitialURL();
    if (isStripeReturnUrl(url)) return null;
    if (isPurchasesDeepLink(url)) {
      queueCallReminderFromUrl(url);
      whenVersionGateAllowsNavigation(() => { void flushPendingCallReminder(); });
      return null;
    }
    return url;
  },
  getStateFromPath(path, options) {
    const clean = path.replace(/^\//, '').split('?')[0];
    if (clean === 'wallet' || isWalletDeepLink(path)) {
      return {
        routes: [{
          name: 'MainTabs',
          state: { routes: [{ name: 'Wallet' }] },
        }],
      };
    }
    return getStateFromPath(path, options);
  },
  subscribe(listener) {
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (isStripeReturnUrl(url)) return;
      if (isPurchasesDeepLink(url)) {
        queueCallReminderFromUrl(url);
        whenVersionGateAllowsNavigation(() => { void flushPendingCallReminder(); });
        return;
      }
      listener(url);
    });
    return () => sub.remove();
  },
  config: {
    screens: {
      // BuyerNavigator is a Stack → BuyerTabs (Tab) → individual screens.
      // The nested path must mirror the actual navigator hierarchy so that
      // leadco://my-leads correctly reaches the MyLeads Tab screen.
      MainTabs: {
        screens: {
          Buy: 'live-feed',
          Sell: 'sell',
          Wallet: 'wallet',
          Inbox: 'inbox',
          Account: 'account',
        },
      },
    },
  },
};

export function AppNavigator() {
  const { session, profile, loading, isGuest, authStart, effectiveRole } = useAuth();
  const { setPreDashboard, mode } = useTheme();
  // Live navigation theme — recomputed whenever the appearance mode changes so
  // the tab bar + scene backgrounds follow light/dark/inner-light.
  const navTheme = useMemo(() => buildNavTheme(mode), [mode]);

  const canBuy = !!profile?.can_buy || profile?.role === 'buyer' || profile?.role === 'admin';
  const canSell = !!profile?.can_sell || profile?.role === 'provider' || profile?.role === 'admin';
  const buyerNeedsOnboarding =
    !!session && !isGuest && !!profile && canBuy &&
    !(profile.buyer_ready || profile.onboarding_complete);
  const sellerNeedsOnboarding =
    !!session && !isGuest && !!profile && canSell && !canBuy && !profile.onboarding_complete;
  const needsOnboarding = buyerNeedsOnboarding || sellerNeedsOnboarding;

  const preDashboard =
    loading || (!session && !isGuest) || needsOnboarding;

  useEffect(() => {
    setPreDashboard(preDashboard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preDashboard]);

  // Once the user is signed in and fully in the app (past the gate/onboarding),
  // consider the gentle one-time "Rate this app?" soft-ask. The helper itself
  // enforces "only after a few days, only once", so this is safe to trigger on
  // entry; we just guard against re-firing within a single app session.
  const reviewAsked = useRef(false);
  useEffect(() => {
    const inApp = !!session && !isGuest && !!profile && !needsOnboarding;
    if (inApp && !reviewAsked.current) {
      reviewAsked.current = true;
      const t = setTimeout(() => { maybePromptForReview(); }, 4000); // let the UI settle first
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, isGuest, profile, needsOnboarding]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={Colors.orange} size="large" />
      </View>
    );
  }

  if (needsOnboarding) {
    return <OnboardingScreen />;
  }

  // The interactive tutorial overlay runs for signed-in buyers/providers only
  // (not guests/admins). Mounting it here subscribes it to openTour(), so the
  // Account → "Replay Tutorial" button actually reopens it (and it auto-shows
  // once per role on first login).
  const tourRole: 'buyer' | 'provider' | null =
    !!session && !isGuest && profile && profile.role !== 'admin'
      ? (profile.can_sell && !profile.can_buy ? 'provider' : 'buyer')
      : null;

  return (
    <NavigationContainer ref={navigationRef} theme={navTheme} linking={linking}>
      {!session && !isGuest
        ? <AuthNavigator initialRouteName={authStart} />
        : isGuest
          ? <MainNavigator />
          : effectiveRole === 'admin'
            ? <AdminNavigator />
            : <MainNavigator />
      }
      {tourRole && <WelcomeTour role={tourRole} />}
    </NavigationContainer>
  );
}
