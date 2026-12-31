/** Platform-pay 3DS helpers. No react-native imports so they can be unit tested. */

export type PlatformPayIntentStatus = string | undefined;

export function isPlatformPaySuccessStatus(status: PlatformPayIntentStatus): boolean {
  return status === 'Succeeded' || status === 'Processing';
}

export function platformPayNeedsNextAction(
  status: PlatformPayIntentStatus,
  _error?: { code?: string; message?: string; declineCode?: string; stripeErrorCode?: string } | null,
): boolean {
  // Only an open requires_action intent can still show a 3DS challenge.
  // authentication_required on a failed Google Pay intent means Stripe already
  // declined because that wallet token cannot complete 3DS.
  return status === 'RequiresAction';
}

export function platformPayAuthenticationDeclined(
  status: PlatformPayIntentStatus,
  error?: { code?: string; message?: string; declineCode?: string; stripeErrorCode?: string } | null,
): boolean {
  if (status === 'RequiresAction') return false;
  const blob = [error?.code, error?.declineCode, error?.stripeErrorCode, error?.message]
    .filter(Boolean)
    .join(' ');
  return /authentication_required|requires authentication/i.test(blob);
}

export function googlePayTestEnvFor(input: {
  dev: boolean;
  apiBaseUrl: string;
  publishableKey?: string | null;
}): boolean {
  const key = String(input.publishableKey ?? '').trim();
  if (key.startsWith('pk_test_')) return true;
  if (key.startsWith('pk_live_')) return false;
  return input.dev || String(input.apiBaseUrl ?? '').includes('test.');
}

export function platformPayFailureMessage(input: {
  canceled?: boolean;
  authenticationRequired?: boolean;
  offerCard?: boolean;
}): string {
  if (input.canceled) {
    return 'Payment canceled. You were not charged. Try again or choose another method.';
  }
  if (input.authenticationRequired) {
    return input.offerCard === false
      ? 'Google Pay could not finish this card’s bank check. You were not charged. Try a different card in Google Pay.'
      : 'Google Pay could not finish this card’s bank check. You were not charged. Tap Pay with card to continue.';
  }
  return input.offerCard === false
    ? 'Google Pay did not complete. You were not charged. Try again or choose another method.'
    : 'Google Pay did not complete. You were not charged. Try again, or tap Pay with card.';
}
