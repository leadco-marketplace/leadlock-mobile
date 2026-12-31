import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GOOGLE_PAY_BUTTON_HEIGHT,
  GOOGLE_PAY_CLEAR_SPACE,
  googlePayButtonTone,
} from './googlePayButton.ts';

describe('googlePayButtonTone', () => {
  it('uses the light button on the dark navy sheet', () => {
    assert.equal(googlePayButtonTone('dark'), 'white');
  });

  it('uses the dark button on light and inner-light sheets', () => {
    assert.equal(googlePayButtonTone('light'), 'black');
    assert.equal(googlePayButtonTone('inner-light'), 'black');
  });
});

describe('Google Pay button layout', () => {
  it('keeps the official button at least 40dp tall and peers with other pay buttons', () => {
    assert.ok(GOOGLE_PAY_BUTTON_HEIGHT >= 40);
    assert.equal(GOOGLE_PAY_BUTTON_HEIGHT, 48);
  });

  it('keeps at least 8dp of clear space around the button', () => {
    assert.ok(GOOGLE_PAY_CLEAR_SPACE >= 8);
  });
});
