'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sign, createVerifier } = require('../src/signedRequest');

const secret = 'test-only-secret';
let clock = Date.UTC(2026, 11, 1, 15, 0, 0);
const verify = createVerifier({ secret, now: () => clock });
const req = (body, key = secret) => {
  const payload = JSON.stringify(body);
  return { payload, sig: sign(payload, key) };
};

test('Signed API accepts a fresh, correctly signed request once', () => {
  const r = verify(req({ action: 'health', ts: clock, nonce: 'n-1' }));
  assert.equal(r.ok, true);
});

test('Signed API rejects a replayed nonce', () => {
  const r = verify(req({ action: 'health', ts: clock, nonce: 'n-1' }));
  assert.equal(r.error, 'replayed request');
});

test('Signed API rejects a bad signature', () => {
  assert.equal(verify(req({ action: 'health', ts: clock, nonce: 'n-2' }, 'wrong-secret')).error, 'bad signature');
});

test('Signed API rejects a tampered payload', () => {
  const good = req({ action: 'health', ts: clock, nonce: 'n-3' });
  const tampered = { payload: good.payload.replace('health', 'export'), sig: good.sig };
  assert.equal(verify(tampered).error, 'bad signature');
});

test('Signed API rejects a stale timestamp', () => {
  assert.equal(verify(req({ action: 'health', ts: clock - 10 * 60 * 1000, nonce: 'n-4' })).error, 'stale request');
});

test('Signed API rejects unsigned calls', () => {
  assert.equal(verify({ action: 'health' }).error, 'unsigned request');
  assert.equal(verify().error, 'unsigned request');
});
