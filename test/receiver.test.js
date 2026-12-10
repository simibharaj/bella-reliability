'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createReceiver } = require('../src/receiver');

const AGENT = 'agent_bella';

/** A fake provider and fake side effects that count every call. Nothing real is contacted. */
function setup({ down = false, crmDown = false } = {}) {
  const state = { down, crmDown };
  const conversations = new Map();
  const counts = { log: 0, crm: 0, email: 0, report: 0 };
  const provider = {
    async getConversation(id) {
      if (state.down) throw new Error('provider unavailable (429)');
      return conversations.get(id) || null;
    },
  };
  const effects = {
    log: () => { counts.log++; return 'row written'; },
    crm: () => { if (state.crmDown) throw new Error('CRM outage for contact (555) 201-0142'); counts.crm++; return 'synced'; },
    email: () => { counts.email++; return 'draft created, not sent'; },
    report: () => { counts.report++; return 'refreshed'; },
  };
  const rx = createReceiver({ agentId: AGENT, provider, effects });
  const call = (id, account, extra = {}) => conversations.set(id, { agent_id: AGENT, account_id: account, outcome: 'INFO_REQUEST', started_at: 1000, ...extra });
  return { rx, state, counts, call };
}

test('Missing agent_id is rejected and nothing is written', async () => {
  const { rx } = setup();
  assert.equal((await rx.handle({ conversation_id: 'conv_1' })).error, 'missing agent_id');
  assert.equal(rx.ledger.size, 0);
});

test('Wrong agent_id is rejected and nothing is written', async () => {
  const { rx } = setup();
  assert.equal((await rx.handle({ agent_id: 'agent_other', conversation_id: 'conv_1' })).error, 'wrong agent_id');
  assert.equal(rx.ledger.size, 0);
});

test('An event for a conversation the provider does not have is rejected, nothing written', async () => {
  const { rx } = setup();
  assert.equal((await rx.handle({ agent_id: AGENT, conversation_id: 'conv_ghost' })).error, 'provider has no such conversation');
  assert.equal(rx.ledger.size, 0);
});

test('A verified event runs every step once with a receipt per step', async () => {
  const { rx, call, counts } = setup();
  call('conv_1', 'acct_A');
  const r = await rx.handle({ agent_id: AGENT, conversation_id: 'conv_1' });
  assert.equal(r.status, 'COMPLETE');
  assert.deepEqual(counts, { log: 1, crm: 1, email: 1, report: 1 });
  const row = rx.ledger.get('conv_1');
  for (const s of ['log', 'crm', 'email', 'memory', 'report']) assert.match(row[`${s}_status`], /^OK /);
});

test('A replayed event creates no duplicate row, sync, draft or memory change', async () => {
  const { rx, call, counts } = setup();
  call('conv_1', 'acct_A');
  await rx.handle({ agent_id: AGENT, conversation_id: 'conv_1' });
  const again = await rx.handle({ agent_id: AGENT, conversation_id: 'conv_1' });
  assert.equal(again.duplicate, true);
  assert.deepEqual(counts, { log: 1, crm: 1, email: 1, report: 1 });
});

test('Forged webhook fields cannot redirect effects to another account', async () => {
  const { rx, call } = setup();
  call('conv_1', 'acct_A');
  await rx.handle({ agent_id: AGENT, conversation_id: 'conv_1', account_id: 'acct_B' });
  assert.equal(rx.ledger.get('conv_1').account_id, 'acct_A');
  assert.equal(rx.accounts.has('acct_B'), false);
});

test('Provider outage: recorded as UNVERIFIED with no effects, then processed once on replay', async () => {
  const { rx, call, counts, state } = setup({ down: true });
  call('conv_1', 'acct_A');
  const first = await rx.handle({ agent_id: AGENT, conversation_id: 'conv_1' });
  assert.equal(first.status, 'UNVERIFIED');
  assert.deepEqual(counts, { log: 0, crm: 0, email: 0, report: 0 });
  state.down = false;
  const replayed = await rx.replay('conv_1');
  assert.equal(replayed.status, 'COMPLETE');
  assert.deepEqual(counts, { log: 1, crm: 1, email: 1, report: 1 });
});

test('Partial failure stays visible and ok is false; retry re-runs only the failed step', async () => {
  const { rx, call, counts, state } = setup({ crmDown: true });
  call('conv_1', 'acct_A');
  const r = await rx.handle({ agent_id: AGENT, conversation_id: 'conv_1' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 'PARTIAL');
  assert.match(rx.ledger.get('conv_1').crm_status, /^FAIL/);
  state.crmDown = false;
  const fixed = await rx.retry('conv_1', 'crm');
  assert.equal(fixed.status, 'COMPLETE');
  assert.deepEqual(counts, { log: 1, crm: 1, email: 1, report: 1 });
});

test('Retrying a step that already succeeded is refused', async () => {
  const { rx, call, counts } = setup();
  call('conv_1', 'acct_A');
  await rx.handle({ agent_id: AGENT, conversation_id: 'conv_1' });
  assert.equal((await rx.retry('conv_1', 'email')).ok, false);
  assert.equal(counts.email, 1);
});

test('An older call arriving late cannot overwrite newer memory', async () => {
  const { rx, call } = setup();
  call('conv_new', 'acct_A', { started_at: 2000, outcome: 'BUSY_CALLBACK' });
  call('conv_old', 'acct_A', { started_at: 1000, outcome: 'NO_ANSWER' });
  await rx.handle({ agent_id: AGENT, conversation_id: 'conv_new' });
  await rx.handle({ agent_id: AGENT, conversation_id: 'conv_old' });
  assert.equal(rx.accounts.get('acct_A').lastOutcome, 'BUSY_CALLBACK');
  assert.match(rx.ledger.get('conv_old').memory_status, /^SKIPPED/);
});
