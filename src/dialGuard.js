'use strict';
/**
 * The check that runs before every live call. Returns '' when a call may go out, or the reason it can't.
 *
 * Reference version of the guard in Bella's live dialer. Every rule here has a matching test,
 * and the dialer places at most one call per run, only after this returns ''.
 */

const DEFAULTS = {
  liveCalls: false,                         // kill switch: off unless explicitly turned on
  windows: '10:00-11:30,14:00-16:00',       // practice-local time, weekdays
  maxPerDay: 15,                            // live calls per day, all practices
  failStop: 3,                              // this many failed or unconfirmed calls stops the day
  officeCallsPer7Days: 2,
  emailOnlyStates: ['CA', 'WA', 'TX', 'OK', 'MD'],
  timeZones: {
    FL: 'America/New_York', GA: 'America/New_York', NC: 'America/New_York',
    TN: 'America/Chicago', AL: 'America/Chicago', AZ: 'America/Phoenix', CA: 'America/Los_Angeles',
  },
  homeTimeZone: 'America/New_York',         // the dialer's own day, for daily caps
  holidays: [],                             // 'YYYY-MM-DD'
  testNumber: '',                           // the approved test line; never dialed as a live call
};
const FAILED = ['FAILED', 'NOT_PLACED', 'UNKNOWN'];

function parseWindows(text) {
  return String(text || '').split(',').map((w) => w.trim()).filter(Boolean).map((w) => {
    const [a, b] = w.split('-').map((t) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); });
    return [a, b];
  });
}

function localTime(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    dow: parts.weekday.toUpperCase().slice(0, 3),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function digits(phone) {
  return String(phone || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
}

/** A real US main line: 10 digits, valid area code and exchange, not the 555-01xx fictional range, not the test line. */
function isUsMainLine(phone, testNumber = '') {
  const d = digits(phone);
  if (d.length !== 10) return false;
  if (/[01]/.test(d[0]) || /[01]/.test(d[3])) return false;
  if (d.slice(3, 6) === '555' && d.slice(6, 8) === '01') return false;
  if (testNumber && d === digits(testNumber)) return false;
  return true;
}

function callBlockReason(account, ctx) {
  const cfg = { ...DEFAULTS, ...(ctx.config || {}) };
  const now = ctx.now;
  const requests = ctx.requests || [];

  if (!cfg.liveCalls) return 'live calls are off';
  if (account.doNotContact) return 'do not contact';
  if (!account.enrolled) return 'not enrolled in a sequence';
  const state = String(account.state || '').toUpperCase();
  if (!state) return 'no state on this practice';
  if (cfg.emailOnlyStates.includes(state)) return `${state} is email only`;
  const tz = cfg.timeZones[state];
  if (!tz) return `no time zone for ${state}; not calling`;
  if (!isUsMainLine(account.phone, cfg.testNumber)) return 'not a valid US main line';

  const local = localTime(now, tz);
  if (local.dow === 'SAT' || local.dow === 'SUN' || cfg.holidays.includes(local.day)) return 'not a business day at the practice';
  if ((account.closedDays || []).includes(local.dow)) return `the office is closed on ${local.dow}`;
  if (!parseWindows(cfg.windows).some(([a, b]) => local.minutes >= a && local.minutes < b)) return 'outside calling hours at the practice';

  if (requests.some((r) => r.status === 'IN_PROGRESS')) return 'another call is still live';
  const dayOf = (d) => localTime(d, cfg.homeTimeZone).day;
  const today = dayOf(now);
  const todays = requests.filter((r) => dayOf(r.at) === today);
  if (todays.length >= cfg.maxPerDay) return `daily live-call limit reached (${todays.length} of ${cfg.maxPerDay})`;
  const bad = todays.filter((r) => FAILED.includes(r.status)).length;
  if (bad >= cfg.failStop) return `stopped for today: ${bad} live calls failed or could not be confirmed`;

  const office = requests.filter((r) => r.office === account.office);
  if (office.some((r) => dayOf(r.at) === today)) return 'this office already got a live call today';
  const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const lastWeek = office.filter((r) => r.at.getTime() > weekAgo).length;
  if (lastWeek >= cfg.officeCallsPer7Days) return `this office already had ${lastWeek} live calls in the last 7 days`;
  return '';
}

module.exports = { DEFAULTS, parseWindows, localTime, isUsMainLine, callBlockReason };
