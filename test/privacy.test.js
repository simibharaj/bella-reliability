'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const p = require('../src/privacy');

const finished = {
  conversation_id: 'conv_a1b2c3d4', status: 'COMPLETE', verified: 'provider',
  outcome: 'INFO_REQUEST', duration_s: 95.4, connected: true,
};

test('A raw provider error with an email and phone number never reaches analytics', () => {
  const row = {
    ...finished, status: 'PARTIAL',
    email_status: 'FAIL Gmail rejected draft to jane.doe@example.com',
    crm_status: 'FAIL contact (555) 201-0142 not found',
  };
  assert.ok(p.findPrivateData(row).length >= 2, 'sanity: the raw row does contain private data');
  const ev = p.errorEvent(row, 'live');
  assert.deepEqual(ev.properties.error_codes, ['CRM_FAIL', 'EMAIL_FAIL']);
  assert.deepEqual(p.findPrivateData(ev), []);
});

test('An unverified call is never counted as a completed call', () => {
  assert.equal(p.callEvent({ ...finished, status: 'UNVERIFIED', verified: 'no' }, 'live'), null);
  assert.equal(p.callEvent({ ...finished, verified: 'no' }, 'live'), null);
  assert.equal(p.callEvent({ ...finished, status: 'PROCESSING' }, 'live'), null);
  assert.equal(p.callEvent(finished, 'live').event, 'call_completed');
});

test('An unverified event becomes a VERIFICATION_FAILED code, not a call', () => {
  assert.deepEqual(p.errorCodes({ status: 'UNVERIFIED' }), ['VERIFICATION_FAILED']);
});

test('The same call always gets the same event id, so re-sends are deduplicated', () => {
  const a = p.callEvent(finished, 'live');
  const b = p.callEvent({ ...finished, outcome: 'VOICEMAIL' }, 'live');
  const c = p.callEvent({ ...finished, conversation_id: 'conv_zzzz9999' }, 'live');
  assert.equal(a.uuid, b.uuid, 'id depends on the conversation, not on fields that can change');
  assert.notEqual(a.uuid, c.uuid);
  assert.match(a.uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('Free text can never ride along in a fixed-vocabulary field', () => {
  assert.equal(p.enumOrOther('VOICEMAIL', p.OUTCOMES), 'VOICEMAIL');
  assert.equal(p.enumOrOther('Dr. Smith said call back at 555-201-0142', p.OUTCOMES), 'OTHER');
  assert.equal(p.enumOrOther('', p.OUTCOMES), 'UNKNOWN');
  assert.equal(p.callEvent({ ...finished, outcome: 'call me at home' }, 'live').properties.outcome, 'OTHER');
});

test('Step statuses are reduced to codes', () => {
  assert.equal(p.stepCode('OK draft created'), 'OK');
  assert.equal(p.stepCode('FAILED: 500 from provider'), 'FAIL');
  assert.equal(p.stepCode('NOT RUN (event not verified)'), 'NOT_RUN');
  assert.equal(p.stepCode('SKIPPED: no email given'), 'SKIPPED');
  assert.equal(p.stepCode('something odd'), 'UNKNOWN');
});

test('Only opaque ids pass; a phone number or email in an id field is dropped', () => {
  assert.equal(p.safeId('conv_a1b2c3d4'), 'conv_a1b2c3d4');
  assert.equal(p.safeId('5552010142'), '');
  assert.equal(p.safeId('jane.doe@example.com'), '');
});

test('Test calls are tagged as tests, so they never count as results', () => {
  assert.equal(p.callEvent(finished, 'test').properties.is_test, true);
  assert.equal(p.callEvent(finished, undefined).properties.is_test, true, 'unknown environment = test');
  assert.equal(p.callEvent(finished, 'live').properties.is_test, false);
});
