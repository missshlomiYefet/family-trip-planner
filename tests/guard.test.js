import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screenFor } from '../js/guard.js';

test('without signing in, only onboarding and sign-in open', () => {
  for (const screen of ['home', 'family', 'trips', 'plan', 'anything']) {
    assert.equal(screenFor(screen, null), 'signin');
  }
  assert.equal(screenFor('onboarding', null), 'onboarding');
});

test('a signed-in user skips the sign-in screen', () => {
  const session = { user: { id: '1' } };
  assert.equal(screenFor('signin', session), 'home');
  assert.equal(screenFor('trips', session), 'trips');
});
