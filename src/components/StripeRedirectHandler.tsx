import { useEffect } from 'react';
import { Linking } from 'react-native';
import { useStripe } from '@stripe/stripe-react-native';
import { ensureStripe, isStripeReturnUrl } from '@/lib/stripePay';

/** Completes Cash App and 3DS redirects back into the app. */
export function StripeRedirectHandler() {
  const { handleURLCallback } = useStripe();

  useEffect(() => {
    const handle = (url: string | null) => {
      if (!isStripeReturnUrl(url) || !url) return;
      void ensureStripe().then((ready) => {
        if (!ready) return;
        handleURLCallback(url).catch(() => {});
      });
    };
    Linking.getInitialURL().then(handle).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => sub.remove();
  }, [handleURLCallback]);

  return null;
}
