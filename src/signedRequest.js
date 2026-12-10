'use strict';
/**
 * Signed requests for the private dashboard API.
 *
 * Every request carries an HMAC-SHA256 signature, a timestamp and a single-use nonce.
 * A wrong signature, an old timestamp or a reused nonce is refused. The secret is never
 * returned by any endpoint and never logged.
 */
const crypto = require('node:crypto');

function sign(payload, secret) {
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

/** Constant-time compare, so the check doesn't leak how much of a signature was right. */
function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function createVerifier({ secret, windowMs = 5 * 60 * 1000, now = () => Date.now(), seen = new Map() }) {
  if (!secret) throw new Error('secret required');
  return function verify(req = {}) {
    if (!req.payload || !req.sig) return { ok: false, error: 'unsigned request' };
    if (!safeEqual(sign(req.payload, secret), String(req.sig).toLowerCase())) return { ok: false, error: 'bad signature' };
    let body;
    try { body = JSON.parse(req.payload); } catch { return { ok: false, error: 'bad payload' }; }
    if (!Number.isFinite(body.ts) || Math.abs(now() - body.ts) > windowMs) return { ok: false, error: 'stale request' };
    if (!body.nonce || seen.has(body.nonce)) return { ok: false, error: 'replayed request' };
    seen.set(body.nonce, now());
    for (const [nonce, at] of seen) if (now() - at > windowMs * 2) seen.delete(nonce);
    return { ok: true, body };
  };
}

module.exports = { sign, safeEqual, createVerifier };
