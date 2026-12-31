import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  googlePayTestEnvFor,
  isPlatformPaySuccessStatus,
  platformPayAuthenticationDeclined,
  platformPayFailureMessage,
  platformPayNeedsNextAction,
} from './platformPayAuth.ts';

describe('platformPayNeedsNextAction', () => {
  it('runs 3DS when the PaymentIntent is waiting for authentication', () => {
    assert.equal(platformPayNeedsNextAction('RequiresAction'), true);
  });

  it('does not start a challenge after Google Pay already declined authentication_required', () => {
    assert.equal(
      platformPayNeedsNextAction('RequiresPaymentMethod', {
        code: 'Failed',
        message: 'This payment requires authentication',
        declineCode: 'authentication_required',
      }),
      false,
    );
  });

  it('does not treat a normal decline as a 3DS challenge', () => {
    assert.equal(
      platformPayNeedsNextAction('RequiresPaymentMethod', { code: 'Failed', message: 'card_declined' }),
      false,
    );
  });
});

describe('googlePayTestEnvFor', () => {
  it('uses Google Pay TEST when the Stripe key is a test key', () => {
    assert.equal(googlePayTestEnvFor({ dev: false, apiBaseUrl: 'https://www.nabbitmarketplace.com', publishableKey: 'pk_test_abc' }), true);
  });

  it('uses Google Pay production when the Stripe key is live', () => {
    assert.equal(googlePayTestEnvFor({ dev: false, apiBaseUrl: 'https://test.nabbitmarketplace.com', publishableKey: 'pk_live_abc' }), false);
  });

  it('falls back to the test API host when the key is unknown', () => {
    assert.equal(googlePayTestEnvFor({ dev: false, apiBaseUrl: 'https://test.nabbitmarketplace.com' }), true);
  });
});

describe('platformPayFailureMessage', () => {
  it('tells the buyer to pay with card after a 3DS failure', () => {
    assert.match(platformPayFailureMessage({ authenticationRequired: true }), /Pay with card/);
  });

  it('treats a failed Google Pay authentication_required result as a decline', () => {
    assert.equal(
      platformPayAuthenticationDeclined('RequiresPaymentMethod', {
        code: 'Failed',
        declineCode: 'authentication_required',
      }),
      true,
    );
  });

  it('does not claim success wording on cancel', () => {
    assert.match(platformPayFailureMessage({ canceled: true }), /canceled/);
  });
});

describe('isPlatformPaySuccessStatus', () => {
  it('accepts succeeded and processing', () => {
    assert.equal(isPlatformPaySuccessStatus('Succeeded'), true);
    assert.equal(isPlatformPaySuccessStatus('RequiresAction'), false);
  });
});
