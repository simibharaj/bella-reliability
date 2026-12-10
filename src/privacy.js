'use strict';
/**
 * What is allowed to leave the call system for analytics.
 *
 * Reference version of the rules in Bella's analytics sync (production runs on Google Apps Script).
 * The idea: analytics gets fixed codes and allowlisted fields only. Raw provider errors, notes,
 * names, phone numbers, emails and transcripts stay in the restricted operational store.
 */
const crypto = require('node:crypto');

const OUTCOMES = [
  'QUALIFIED_HANDOFF', 'INFO_REQUEST', 'INTERESTED_NOT_READY', 'DECISION_MAKER_IDENTIFIED',
  'BUSY_CALLBACK', 'VOICEMAIL', 'NO_ANSWER', 'CALL_DROPPED', 'WRONG_NUMBER',
  'NOT_INTERESTED', 'DO_NOT_CALL', 'CALL_FAILED',
];
const STEPS = ['log', 'crm', 'email', 'memory', 'report'];
const FINAL_STATUSES = ['COMPLETE', 'PARTIAL', 'HISTORICAL'];

/** A value from a fixed list, or OTHER / UNKNOWN. Free text can never ride along. */
function enumOrOther(value, allowed) {
  const s = String(value ?? '').trim();
  if (!s) return 'UNKNOWN';
  return allowed.includes(s) ? s : 'OTHER';
}

/** A step status like "FAIL Gmail rejected draft to ..." reduced to a code: OK, FAIL, SKIPPED, PENDING, NOT_RUN, BLOCKED. */
function stepCode(status) {
  const raw = String(status ?? '');
  const m = raw.toUpperCase().match(/^(OK|FAILED|FAIL|SKIPPED|PENDING|NOT RUN|BLOCKED)\b/);
  if (!m) return raw ? 'UNKNOWN' : '';
  return m[1] === 'FAILED' ? 'FAIL' : m[1].replace(' ', '_');
}

/** Failed steps as codes, e.g. ['EMAIL_FAIL'] or ['VERIFICATION_FAILED']. Never the raw message. */
function errorCodes(row) {
  const codes = STEPS
    .filter((s) => stepCode(row[`${s}_status`]) === 'FAIL')
    .map((s) => `${s.toUpperCase()}_FAIL`);
  if (row.status === 'UNVERIFIED') codes.push('VERIFICATION_FAILED');
  return codes.length ? codes : ['PIPELINE_ERROR'];
}

/** A call counts only when the receiver finished it and the provider confirmed it. */
function isEligibleCall(row) {
  return FINAL_STATUSES.includes(String(row.status)) && row.verified === 'provider';
}

/** Same key in, same id out, so a re-sent event is deduplicated instead of double counted. */
function eventId(key) {
  const h = crypto.createHash('sha256').update(String(key)).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Opaque ids only (e.g. conv_ab12). Anything else is dropped. */
function safeId(value) {
  const s = String(value ?? '');
  return /^[a-z]+_[A-Za-z0-9]{4,80}$/.test(s) ? s : '';
}

/** The analytics event for one finished call, or null if it must not be counted. */
function callEvent(row, environment) {
  if (!isEligibleCall(row)) return null;
  return {
    event: 'call_completed',
    uuid: eventId(`call|${row.conversation_id}`),
    properties: {
      conversation_id: safeId(row.conversation_id),
      outcome: enumOrOther(row.outcome, OUTCOMES),
      duration_s: Math.max(0, Math.round(Number(row.duration_s) || 0)),
      connected: row.connected === true,
      is_test: environment !== 'live',
    },
  };
}

/** The analytics event for a pipeline problem: codes only. */
function errorEvent(row, environment) {
  const codes = errorCodes(row);
  const steps = Object.fromEntries(STEPS.map((s) => [`${s}_status`, stepCode(row[`${s}_status`])]));
  return {
    event: 'pipeline_error',
    uuid: eventId(`err|${row.conversation_id}|${codes.join('|')}`),
    properties: { conversation_id: safeId(row.conversation_id), error_codes: codes, ...steps, is_test: environment !== 'live' },
  };
}

const PRIVATE_PATTERNS = {
  email: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  phone: /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/,
};

/** Every place in a value that looks like an email or phone number. Used to scan outgoing events. */
function findPrivateData(value, path = '$', found = []) {
  if (value === null || value === undefined) return found;
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) findPrivateData(v, `${path}.${k}`, found);
    return found;
  }
  const s = String(value);
  for (const [kind, re] of Object.entries(PRIVATE_PATTERNS)) if (re.test(s)) found.push({ path, kind });
  return found;
}

module.exports = {
  OUTCOMES, STEPS, enumOrOther, stepCode, errorCodes, isEligibleCall, eventId, safeId,
  callEvent, errorEvent, findPrivateData,
};
