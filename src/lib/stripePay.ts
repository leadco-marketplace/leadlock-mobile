import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { initStripe, PlatformPay } from '@stripe/stripe-react-native';
import {
  googlePayTestEnvFor,
  isPlatformPaySuccessStatus,
  platformPayAuthenticationDeclined,
  platformPayFailureMessage,
  platformPayNeedsNextAction,
} from '@/lib/platformPayAuth';

export const STRIPE_MERCHANT_ID =
  (Constants.expoConfig?.extra?.stripeMerchantId as string) ?? 'merchant.com.leadco.marketplace';

export const STRIPE_UNAVAILABLE_MESSAGE =
  'Payments are temporarily unavailable. Please try again in a moment.';

let initializedKey: string | null = null;

export function configuredStripePublishableKey(): string {
  return String(Constants.expoConfig?.extra?.stripePublishableKey ?? '').trim();
}

export function isStripePublishableKey(value?: string | null): boolean {
  const key = String(value ?? '').trim();
  return key.startsWith('pk_live_') || key.startsWith('pk_test_');
}

export function stripeIsInitialized(): boolean {
  return initializedKey != null;
}

export function appScheme(): string {
  return (Constants.expoConfig?.scheme as string) ?? 'leadco';
}

/** Deep link Stripe uses to return from Cash App and 3DS. */
export function stripeReturnURL(): string {
  return `${appScheme()}://stripe-redirect`;
}

export function isStripeReturnUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return url.includes('stripe-redirect') || url.includes('safepay') || url.includes('stripe_redirect');
}

/**
 * Initialize Stripe with the server key when present, otherwise the build-time
 * publishable key. Returns false when no usable key is available so callers can
 * show a friendly error instead of hitting native Stripe APIs uninitialized.
 */
export async function ensureStripe(publishableKey?: string | null): Promise<boolean> {
  const key = String(publishableKey ?? '').trim() || configuredStripePublishableKey();
  if (!isStripePublishableKey(key)) return stripeIsInitialized();
  if (initializedKey === key) return true;
  try {
    await initStripe({
      publishableKey: key,
      merchantIdentifier: STRIPE_MERCHANT_ID,
      urlScheme: appScheme(),
      setReturnUrlSchemeOnAndroid: true,
    });
    initializedKey = key;
    return true;
  } catch {
    // StripeProvider may already have initialized this key at launch.
    if (initializedKey === key || configuredStripePublishableKey() === key) {
      initializedKey = key;
      return true;
    }
    return stripeIsInitialized();
  }
}

/** Google Pay TEST when Stripe is in test mode; production Google Pay with a live key. */
export function googlePayTestEnv(publishableKey?: string | null): boolean {
  return googlePayTestEnvFor({
    dev: __DEV__,
    apiBaseUrl: String(Constants.expoConfig?.extra?.apiBaseUrl ?? ''),
    publishableKey: publishableKey ?? configuredStripePublishableKey(),
  });
}

export function walletPaySheetOptions(kind: 'payment' | 'setup' = 'payment') {
  const applePay = Platform.OS === 'ios' ? { merchantCountryCode: 'US' as const } : undefined;
  const googlePay = Platform.OS === 'android'
    ? { merchantCountryCode: 'US', testEnv: googlePayTestEnv() }
    : undefined;
  return {
    merchantDisplayName: 'Nabbit Marketplace',
    returnURL: stripeReturnURL(),
    applePay,
    googlePay,
    allowsDelayedPaymentMethods: kind === 'payment',
  };
}

type StripeIntentStatus = string | undefined;

export async function waitForPaymentIntent(
  retrievePaymentIntent: (clientSecret: string) => Promise<{ paymentIntent?: { status?: StripeIntentStatus } | null; error?: { message?: string } | null }>,
  clientSecret: string,
): Promise<'succeeded' | 'processing' | 'failed' | 'canceled'> {
  for (let i = 0; i < 20; i++) {
    const { paymentIntent } = await retrievePaymentIntent(clientSecret);
    const status = paymentIntent?.status;
    if (status === 'Succeeded') return 'succeeded';
    if (status === 'Canceled') return 'canceled';
    if (status === 'RequiresPaymentMethod') return 'failed';
    if (status === 'Processing' && i >= 8) return 'processing';
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return 'processing';
}

export { verifyCashAppAfterSdkError, cashAppSdkErrorStillPending, type CashAppSdkErrorVerdict } from './cashAppVerify';

export function cashAppFailureMessage(error?: { code?: string; message?: string } | null): string {
  if (!error || error.code === 'Canceled') {
    return 'Cash App payment was canceled. Your wallet was not changed.';
  }
  const message = error.message ?? '';
  if (/declin/i.test(message) || /cancel/i.test(message)) {
    return 'Cash App payment was not completed. Your wallet was not changed.';
  }
  return message && !/^[a-z0-9_]+$/.test(message)
    ? message
    : 'Cash App payment was not completed. Your wallet was not changed.';
}

type CustomerIntent = {
  customerId?: string | null;
  customer_id?: string | null;
  ephemeralKey?: string | null;
  ephemeral_key?: string | null;
  customerEphemeralKeySecret?: string | null;
  customer_ephemeral_key_secret?: string | null;
  customerSessionClientSecret?: string | null;
  customer_session_client_secret?: string | null;
};

/** PaymentSheet customer fields. Omit them when the server did not return a key. */
export function paymentSheetCustomer(intent: CustomerIntent | null | undefined): {
  customerId?: string;
  customerEphemeralKeySecret?: string;
  customerSessionClientSecret?: string;
} {
  if (!intent) return {};
  const customerId = intent.customerId || intent.customer_id || undefined;
  const session = intent.customerSessionClientSecret || intent.customer_session_client_secret || undefined;
  const ephemeral = intent.customerEphemeralKeySecret
    || intent.customer_ephemeral_key_secret
    || intent.ephemeralKey
    || intent.ephemeral_key
    || undefined;
  if (session) return { ...(customerId ? { customerId } : {}), customerSessionClientSecret: session };
  if (customerId && ephemeral) return { customerId, customerEphemeralKeySecret: ephemeral };
  return {};
}

export function cardDepositMethod(): 'applepay' | 'googlepay' {
  return Platform.OS === 'ios' ? 'applepay' : 'googlepay';
}

export function platformPayParams(
  amountCents: number,
  label: string,
  publishableKey?: string | null,
): PlatformPay.ConfirmParams {
  const amount = (amountCents / 100).toFixed(2);
  return {
    applePay: {
      merchantCountryCode: 'US',
      currencyCode: 'USD',
      cartItems: [{ label, amount, paymentType: PlatformPay.PaymentType.Immediate }],
    },
    googlePay: {
      testEnv: googlePayTestEnv(publishableKey),
      merchantCountryCode: 'US',
      currencyCode: 'USD',
      merchantName: 'Nabbit Marketplace',
      label,
      amount: amountCents,
    },
  };
}

type PlatformPaySdkError = {
  code?: string;
  message?: string;
  declineCode?: string;
  stripeErrorCode?: string;
} | null | undefined;

type RetrieveIntent = (clientSecret: string) => Promise<{
  paymentIntent?: { status?: string } | null;
  error?: { message?: string } | null;
}>;

/**
 * Confirm Apple Pay / Google Pay, then finish 3DS if Stripe still needs it.
 * Google Pay TEST cards such as Visa ••3253 require a challenge after the sheet.
 */
export async function confirmPlatformPayWithAuth(input: {
  clientSecret: string;
  amountCents: number;
  label: string;
  publishableKey?: string | null;
  offerCard?: boolean;
  confirmPlatformPayPayment: (
    clientSecret: string,
    params: PlatformPay.ConfirmParams,
  ) => Promise<{ error?: PlatformPaySdkError; paymentIntent?: { status?: string } | null }>;
  retrievePaymentIntent: RetrieveIntent;
  handleNextAction: (
    clientSecret: string,
    returnURL?: string,
  ) => Promise<{ error?: PlatformPaySdkError; paymentIntent?: { status?: string } | null }>;
}): Promise<{ ok: true } | { ok: false; canceled: boolean; message: string; error?: PlatformPaySdkError }> {
  const { error, paymentIntent } = await input.confirmPlatformPayPayment(
    input.clientSecret,
    platformPayParams(input.amountCents, input.label, input.publishableKey),
  );

  let status = paymentIntent?.status;
  if (!status) {
    try {
      status = (await input.retrievePaymentIntent(input.clientSecret)).paymentIntent?.status;
    } catch {
      status = undefined;
    }
  }

  if (!error && isPlatformPaySuccessStatus(status)) return { ok: true };
  // GooglePayLauncher.Completed with no SDK error is success unless 3DS is still open.
  if (!error && status !== 'RequiresAction') return { ok: true };

  if (platformPayNeedsNextAction(status, error)) {
    const next = await input.handleNextAction(input.clientSecret, stripeReturnURL());
    const nextStatus = next.paymentIntent?.status
      ?? (await input.retrievePaymentIntent(input.clientSecret).catch(() => ({ paymentIntent: null }))).paymentIntent?.status;
    if (!next.error && isPlatformPaySuccessStatus(nextStatus)) return { ok: true };
    if (!next.error && nextStatus === 'RequiresConfirmation') {
      // 3DS finished; Stripe may still need a moment before Succeeded.
      for (let i = 0; i < 6; i++) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        const polled = (await input.retrievePaymentIntent(input.clientSecret).catch(() => ({ paymentIntent: null }))).paymentIntent?.status;
        if (isPlatformPaySuccessStatus(polled)) return { ok: true };
        if (polled === 'RequiresPaymentMethod' || polled === 'Canceled') break;
      }
    }
    return {
      ok: false,
      canceled: next.error?.code === 'Canceled',
      message: platformPayFailureMessage({
        canceled: next.error?.code === 'Canceled',
        authenticationRequired: true,
        offerCard: input.offerCard,
      }),
      error: next.error ?? error,
    };
  }

  const canceled = error?.code === 'Canceled';
  return {
    ok: false,
    canceled,
    message: platformPayFailureMessage({
      canceled,
      authenticationRequired: platformPayAuthenticationDeclined(status, error),
      offerCard: input.offerCard,
    }),
    error,
  };
}
