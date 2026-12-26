import { navigationRef } from '@/navigation/navigationRef';
import { isPhoneUnverifiedError } from '@/lib/phoneUnverified';

/** Open the in-app phone verification screen when navigation is mounted. */
export function openPhoneVerification(): boolean {
  const nav = navigationRef.current as {
    isReady?: () => boolean;
    navigate?: (name: string) => void;
  } | null;
  if (nav?.isReady?.() && typeof nav.navigate === 'function') {
    nav.navigate('PhoneVerify');
    return true;
  }
  return false;
}

/** If `err` is phone_unverified, open verification and return true. */
export function routeIfPhoneUnverified(err: unknown): boolean {
  if (!isPhoneUnverifiedError(err)) return false;
  openPhoneVerification();
  return true;
}
