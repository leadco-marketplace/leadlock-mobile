import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { stripePublishableKey, googleMapsApiKey, withMapsPlugin } = require('../../configKeys.js');

describe('stripePublishableKey', () => {
  it('reads the live production env var and ignores a test key name', () => {
    assert.equal(
      stripePublishableKey({
        isTest: false,
        env: { STRIPE_PUBLISHABLE_KEY: 'pk_live_abc', TEST_STRIPE_PUBLISHABLE_KEY: 'pk_test_xyz' },
        extraKey: '',
      }),
      'pk_live_abc',
    );
  });

  it('reads the test env var for the test profile', () => {
    assert.equal(
      stripePublishableKey({
        isTest: true,
        env: { STRIPE_PUBLISHABLE_KEY: 'pk_live_abc', TEST_STRIPE_PUBLISHABLE_KEY: 'pk_test_xyz' },
        extraKey: '',
      }),
      'pk_test_xyz',
    );
  });

  it('rejects a live key on the test profile', () => {
    assert.equal(
      stripePublishableKey({
        isTest: true,
        env: { TEST_STRIPE_PUBLISHABLE_KEY: 'pk_live_abc' },
        extraKey: '',
      }),
      '',
    );
  });

  it('falls back to extra.stripePublishableKey when env is empty', () => {
    assert.equal(
      stripePublishableKey({ isTest: false, env: {}, extraKey: 'pk_live_from_extra' }),
      'pk_live_from_extra',
    );
  });
});

describe('googleMapsApiKey', () => {
  it('reads GOOGLE_MAPS_API_KEY for production', () => {
    assert.equal(
      googleMapsApiKey({ isTest: false, env: { GOOGLE_MAPS_API_KEY: 'maps-live' }, extraKey: '' }),
      'maps-live',
    );
  });

  it('prefers TEST_GOOGLE_MAPS_API_KEY on the test profile', () => {
    assert.equal(
      googleMapsApiKey({
        isTest: true,
        env: { GOOGLE_MAPS_API_KEY: 'maps-live', TEST_GOOGLE_MAPS_API_KEY: 'maps-test' },
        extraKey: '',
      }),
      'maps-test',
    );
  });
});

describe('withMapsPlugin', () => {
  it('writes androidGoogleMapsApiKey, which the installed plugin actually reads', () => {
    const next = withMapsPlugin(
      [['react-native-maps', { googleMapsApiKey: '' }]],
      'maps-live',
    );
    assert.deepEqual(next, [['react-native-maps', { googleMapsApiKey: '', androidGoogleMapsApiKey: 'maps-live' }]]);
  });
});
