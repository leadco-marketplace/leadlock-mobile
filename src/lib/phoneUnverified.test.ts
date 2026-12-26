import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isPhoneUnverifiedError } from './phoneUnverified.ts';

describe('isPhoneUnverifiedError', () => {
  it('matches phone_unverified on code, message, or body', () => {
    assert.equal(isPhoneUnverifiedError({ code: 'phone_unverified' }), true);
    assert.equal(isPhoneUnverifiedError({ message: 'phone_unverified' }), true);
    assert.equal(isPhoneUnverifiedError({ body: { error: 'phone_unverified' } }), true);
  });

  it('matches phone_not_verified and no_buyer_phone', () => {
    assert.equal(isPhoneUnverifiedError({ code: 'phone_not_verified' }), true);
    assert.equal(isPhoneUnverifiedError({ code: 'no_buyer_phone' }), true);
  });

  it('ignores unrelated payment errors', () => {
    assert.equal(isPhoneUnverifiedError({ code: 'insert_failed', message: 'Could not unlock' }), false);
    assert.equal(isPhoneUnverifiedError(null), false);
  });
});
