/** Platform-pay 3DS helpers. No react-native imports so they can be unit tested. */

export type PlatformPayIntentStatus = string | undefined;

export function isPlatformPaySuccessStatus(status: PlatformPayIntentStatus): boolean {
  return status === 'Succeeded' || status === 'Processing';
}

export function platformPayNeedsNextAction(
  status: PlatformPayIntentStatus,
  error?: { code?: string; message?: string; declineCode?: string; stripeErrorCode?: string } | null,
): boolean {
  if (status === 'RequiresAction') return true;
  const blob = [error?.code, error?.declineCode, error?.stripeErrorCode, error?.message]
    .filter(Boolean)
    .join(' ');
  return /requires_action|authentication_required/i.test(blob);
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
      ? 'This card needs bank authentication before Google Pay can finish. You were not charged. Try Google Pay again.'
      : 'This card needs bank authentication before Google Pay can finish. You were not charged. Try Google Pay again, or tap Pay with card.';
  }
  return input.offerCard === false
    ? 'Google Pay did not complete. You were not charged. Try again or choose another method.'
    : 'Google Pay did not complete. You were not charged. Try again, or tap Pay with card.';
}
