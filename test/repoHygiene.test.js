'use strict';
/**
 * This repo is public-facing, so CI fails if anything private slips in:
 * real-looking phone numbers, real email addresses, prices or dollar amounts, or anything shaped like a key or production id.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['.git', 'node_modules']);

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return SKIP_DIRS.has(e.name) ? [] : files(full);
    return /\.(js|md|sql|json|yml|yaml|txt)$/.test(e.name) ? [full] : [];
  });
}

const RULES = [
  { name: 'email address', re: /[A-Z0-9._%+-]+@([A-Z0-9-]+\.)+[A-Z]{2,}/gi,
    ok: (m) => /@example\.(com|org|net)$/i.test(m) || /@users\.noreply\.github\.com$/i.test(m) },
  { name: 'phone number', re: /(?:\+?1[\s.-]?)?\(?\b(\d{3})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})\b/g,
    // Allowed: the 555 area code (not in service), impossible area codes starting with 0 or 1,
    // and the 555-0100 to 555-0199 fictional range.
    ok: (m, area, exch, line) => area === '555' || /^[01]/.test(area) || (exch === '555' && line.startsWith('01')) },
  { name: 'price or dollar amount', re: /(\$\s?\d|\d\s?(USD|dollars?)\b)/gi },
  { name: 'analytics project key', re: /phc_[A-Za-z0-9]{10,}/g },
  { name: 'personal API key', re: /phx_[A-Za-z0-9]{10,}/g },
  { name: 'GitHub token', re: /(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g },
  { name: 'secret key', re: /\bsk[_-][A-Za-z0-9_-]{16,}/g },
  { name: 'Apps Script deployment id', re: /AKfyc[A-Za-z0-9_-]{20,}/g },
  { name: 'voice agent or phone id', re: /\b(agent|agtvrsn|agtbrch|phnum)_[a-z0-9]{20,}\b/g },
  { name: 'Google file id', re: /\/d\/[A-Za-z0-9_-]{25,}/g },
];

test('No private data, keys or production ids anywhere in the repo', () => {
  const problems = [];
  for (const file of files(ROOT)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const rule of RULES) {
      for (const m of text.matchAll(rule.re)) {
        if (rule.ok && rule.ok(m[0], ...m.slice(1))) continue;
        problems.push(`${path.relative(ROOT, file)}: ${rule.name}: ${m[0]}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});
