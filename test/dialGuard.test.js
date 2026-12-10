'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { callBlockReason, isUsMainLine } = require('../src/dialGuard');

// Fixtures use the 555 area code, which is not in service, so no real number appears in this repo.
const TEST_LINE = '+1 (555) 201-0199';
const et = (day, hh, mm = 0) => new Date(Date.UTC(2026, 11, day, hh + 5, mm)); // December: Eastern = UTC-5
const office = (id, extra = {}) => ({
  id, office: `office-${id}`, state: 'FL', phone: `(555) 3${id}0-4000`, enrolled: true, ...extra,
});
const on = { liveCalls: true, testNumber: TEST_LINE };
const check = (acc, now, requests = [], config = on) => callBlockReason(acc, { now, requests, config });
const TUE = 1; // Dec 1, 2026 is a Tuesday

test('Off switch: live calls are off by default and nothing dials', () => {
  assert.equal(check(office(1), et(TUE, 10, 30), [], {}), 'live calls are off');
});

test('ON but 8:00am at the practice: outside calling hours', () => {
  assert.equal(check(office(1), et(TUE, 8, 0)), 'outside calling hours at the practice');
});

test('ON but Saturday: nothing dialed', () => {
  assert.equal(check(office(1), et(5, 10, 30)), 'not a business day at the practice');
});

test('Holidays are skipped', () => {
  assert.equal(check(office(1), et(TUE, 10, 30), [], { ...on, holidays: ['2026-12-01'] }), 'not a business day at the practice');
});

test('10:30am Tuesday: a valid office may be called', () => {
  assert.equal(check(office(1), et(TUE, 10, 30)), '');
});

test('Time zones: Tennessee (Central) is skipped at 10:45am Eastern, then allowed at 11:15am Eastern', () => {
  const tn = office(2, { state: 'TN' });
  assert.equal(check(tn, et(TUE, 10, 45)), 'outside calling hours at the practice');
  assert.equal(check(tn, et(TUE, 11, 15)), '');
});

test('Closed days: an office closed on Tuesdays is skipped on Tuesday', () => {
  assert.equal(check(office(1, { closedDays: ['TUE'] }), et(TUE, 10, 30)), 'the office is closed on TUE');
});

test('Email-only states, missing state and unenrolled accounts are refused', () => {
  assert.equal(check(office(1, { state: 'CA' }), et(TUE, 10, 30)), 'CA is email only');
  assert.equal(check(office(1, { state: '' }), et(TUE, 10, 30)), 'no state on this practice');
  assert.equal(check(office(1, { enrolled: false }), et(TUE, 10, 30)), 'not enrolled in a sequence');
});

test('Do not contact is never called', () => {
  assert.equal(check(office(1, { doNotContact: true }), et(TUE, 10, 30)), 'do not contact');
});

test('Phone check: real US main lines only; fictional, short and the test line are refused', () => {
  assert.equal(isUsMainLine('(202) 555-0142'), false, '555-0100 to 555-0199 is the fictional range');
  assert.equal(isUsMainLine('201-0142'), false);
  assert.equal(isUsMainLine(TEST_LINE, TEST_LINE), false);
  assert.equal(isUsMainLine('(155) 310-4000'), false, 'area codes cannot start with 1');
  assert.equal(isUsMainLine('(555) 310-4000'), true);
  assert.equal(check(office(1, { phone: TEST_LINE }), et(TUE, 10, 30)), 'not a valid US main line');
});

test('Single flight: while one call is live, no other call starts', () => {
  const live = [{ office: 'office-9', at: et(TUE, 10, 20), status: 'IN_PROGRESS' }];
  assert.equal(check(office(1), et(TUE, 10, 30), live), 'another call is still live');
});

test('Same office the same day is refused', () => {
  const done = [{ office: 'office-1', at: et(TUE, 10, 5), status: 'COMPLETED' }];
  assert.equal(check(office(1), et(TUE, 14, 30), done), 'this office already got a live call today');
  assert.equal(check(office(2), et(TUE, 14, 30), done), '', 'other offices are still fine');
});

test('Office cap: at most 2 live calls per office in 7 days', () => {
  const daysAgo = (n) => new Date(et(TUE, 10, 0).getTime() - n * 864e5);
  const week = [
    { office: 'office-1', at: daysAgo(2), status: 'COMPLETED' },
    { office: 'office-1', at: daysAgo(5), status: 'COMPLETED' },
  ];
  assert.equal(check(office(1), et(TUE, 10, 30), week), 'this office already had 2 live calls in the last 7 days');
});

test('Daily limit: once reached, the dialer stops for the day', () => {
  const fifteen = Array.from({ length: 15 }, (_, i) => ({ office: `other-${i}`, at: et(TUE, 10, 0), status: 'COMPLETED' }));
  assert.equal(check(office(1), et(TUE, 14, 30), fifteen), 'daily live-call limit reached (15 of 15)');
});

test('Fail stop: 3 failed or unconfirmed calls stop the day', () => {
  const failed = ['FAILED', 'NOT_PLACED', 'UNKNOWN'].map((status, i) => ({ office: `other-${i}`, at: et(TUE, 10, i), status }));
  assert.equal(check(office(1), et(TUE, 10, 30), failed), 'stopped for today: 3 live calls failed or could not be confirmed');
});
