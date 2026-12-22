import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { initStripe } from '@stripe/stripe-react-native';

export const STRIPE_MERCHANT_ID =
  (Constants.expoConfig?.extra?.stripeMerchantId as string) ?? 'merchant.com.leadco.marketplace';

export function appScheme(): string {
  return (Constants.expoConfig?.scheme as string) ?? 'leadco';
}

export async function ensureStripe(publishableKey?: string | null) {
  if (!publishableKey) return;
  try {
    await initStripe({
      publishableKey,
      merchantIdentifier: STRIPE_MERCHANT_ID,
    });
  } catch {
    /* provider already initialized */
  }
}

export function walletPaySheetOptions(kind: 'payment' | 'setup' = 'payment') {
  const applePay = Platform.OS === 'ios' ? { merchantCountryCode: 'US' as const } : undefined;
  const googlePay = Platform.OS === 'android'
    ? { merchantCountryCode: 'US', testEnv: __DEV__ }
    : undefined;
  return {
    merchantDisplayName: 'Nabbit Marketplace',
    returnURL: `${appScheme()}://stripe-redirect`,
    applePay,
    googlePay,
    allowsDelayedPaymentMethods: kind === 'payment',
  };
}

export function cardDepositMethod(): 'applepay' | 'googlepay' {
  return Platform.OS === 'ios' ? 'applepay' : 'googlepay';
}
