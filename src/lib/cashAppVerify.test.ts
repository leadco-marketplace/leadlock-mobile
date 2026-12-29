import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cashAppSdkErrorStillPending, verifyCashAppAfterSdkError } from './cashAppVerify.ts';

function seq(statuses: Array<string | undefined>) {
  let i = 0;
  return async () => {
    const status = statuses[Math.min(i, statuses.length - 1)];
    i++;
    return { paymentIntent: status ? { status } : null };
  };
}

test('SDK error but PaymentIntent already succeeded -> succeeded', async () => {
  assert.equal(await verifyCashAppAfterSdkError(seq(['Succeeded']), 's', { delayMs: 1 }), 'succeeded');
});

test('succeeds a moment after the redirect -> succeeded', async () => {
  assert.equal(await verifyCashAppAfterSdkError(seq(['RequiresAction', 'RequiresAction', 'Succeeded']), 's', { delayMs: 1 }), 'succeeded');
});

test('processing -> processing', async () => {
  assert.equal(await verifyCashAppAfterSdkError(seq(['Processing']), 's', { delayMs: 1 }), 'processing');
});

test('declined back to RequiresPaymentMethod -> failed', async () => {
  assert.equal(await verifyCashAppAfterSdkError(seq(['RequiresPaymentMethod']), 's', { delayMs: 1 }), 'failed');
});

test('still requires action after all attempts -> pending', async () => {
  assert.equal(await verifyCashAppAfterSdkError(seq(['RequiresAction']), 's', { delayMs: 1 }), 'pending');
});

test('canceled -> canceled', async () => {
  assert.equal(await verifyCashAppAfterSdkError(seq(['Canceled']), 's', { delayMs: 1 }), 'canceled');
});

test('retrieve keeps throwing -> failed', async () => {
  const boom = async () => { throw new Error('network'); };
  assert.equal(await verifyCashAppAfterSdkError(boom, 's', { delayMs: 1 }), 'failed');
});

test('SDK Failed with a still-pending intent stays pending', () => {
  assert.equal(cashAppSdkErrorStillPending('pending', { code: 'Failed' }), true);
});

test('SDK Canceled with a still-pending intent is a real cancel', () => {
  assert.equal(cashAppSdkErrorStillPending('pending', { code: 'Canceled' }), false);
});
