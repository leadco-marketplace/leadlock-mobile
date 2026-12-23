import { useEffect } from 'react';
import { Linking } from 'react-native';
import { useStripe } from '@stripe/stripe-react-native';
import { isStripeReturnUrl } from '@/lib/stripePay';

/** Completes Cash App, bank, and 3DS redirects back into the app. */
export function StripeRedirectHandler() {
  const { handleURLCallback } = useStripe();

  useEffect(() => {
    const handle = (url: string | null) => {
      if (!isStripeReturnUrl(url) || !url) return;
      handleURLCallback(url).catch(() => {});
    };
    Linking.getInitialURL().then(handle).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => sub.remove();
  }, [handleURLCallback]);

  return null;
}
