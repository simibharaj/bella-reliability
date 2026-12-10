'use strict';
/**
 * Post-call webhook receiver: verify every event with the provider, then apply its effects exactly once.
 *
 * Reference version of Bella's receiver. The rules:
 *  - The webhook body is only a pointer. Facts (which agent, which account, outcome) come from the
 *    provider's own record of the call, so forged fields can't redirect effects.
 *  - If the provider can't be reached, the event is recorded as UNVERIFIED and nothing runs. Replay later.
 *  - One ledger row per conversation, one receipt per step. A replayed event never runs a step twice.
 *  - A failed step stays visible. A retry re-runs only that step, and a step that succeeded is never re-run.
 *  - An older call arriving late can't overwrite newer account memory.
 */
const STEPS = ['log', 'crm', 'email', 'memory', 'report'];

function createReceiver({ agentId, provider, effects = {}, ledger = new Map(), accounts = new Map() }) {
  const builtIn = {
    memory(row) {
      const acc = accounts.get(row.account_id) || {};
      if (acc.lastCallStart && row.started_at < acc.lastCallStart) return 'SKIPPED older call; newer memory kept';
      accounts.set(row.account_id, { ...acc, lastCallStart: row.started_at, lastOutcome: row.outcome });
      return 'memory updated';
    },
  };

  async function runSteps(row, steps) {
    for (const step of steps) {
      const fn = effects[step] || builtIn[step] || (() => 'nothing to do');
      try {
        const receipt = String((await fn(row)) || 'done');
        row[`${step}_status`] = /^SKIPPED/.test(receipt) ? receipt : `OK ${receipt}`;
      } catch (err) {
        row[`${step}_status`] = `FAIL ${err.message}`; // full detail stays here, in the restricted ledger
      }
    }
    const failed = STEPS.some((s) => /^FAIL/.test(row[`${s}_status`] || ''));
    row.status = failed ? 'PARTIAL' : 'COMPLETE';
  }

  const summary = (row, extra = {}) => ({ ok: row.status === 'COMPLETE', status: row.status, conversation_id: row.conversation_id, ...extra });

  async function handle(event = {}) {
    if (!event.agent_id) return { ok: false, error: 'missing agent_id' };
    if (event.agent_id !== agentId) return { ok: false, error: 'wrong agent_id' };
    const convId = String(event.conversation_id || '');
    if (!/^conv_[A-Za-z0-9]+$/.test(convId)) return { ok: false, error: 'bad conversation id' };

    const existing = ledger.get(convId);
    if (existing && existing.status !== 'UNVERIFIED') return summary(existing, { duplicate: true });

    let conv;
    try {
      conv = await provider.getConversation(convId);
    } catch (err) {
      const row = { conversation_id: convId, status: 'UNVERIFIED', verified: 'no' };
      STEPS.forEach((s) => { row[`${s}_status`] = 'NOT RUN (event not verified)'; });
      ledger.set(convId, row);
      return { ok: false, status: 'UNVERIFIED', retryable: true, conversation_id: convId };
    }
    if (!conv) return { ok: false, error: 'provider has no such conversation' };
    if (conv.agent_id !== agentId) return { ok: false, error: 'conversation belongs to another agent' };

    const row = {
      conversation_id: convId,
      account_id: conv.account_id,        // from the provider's record, never from the webhook body
      outcome: conv.outcome,
      started_at: conv.started_at,
      status: 'PROCESSING',
      verified: 'provider',
    };
    ledger.set(convId, row);
    await runSteps(row, STEPS);
    return summary(row);
  }

  async function retry(convId, step) {
    const row = ledger.get(convId);
    if (!row) return { ok: false, error: 'unknown conversation' };
    if (row.status === 'UNVERIFIED') return { ok: false, error: 'not verified yet; replay the event instead' };
    if (!/^FAIL/.test(row[`${step}_status`] || '')) return { ok: false, error: `${step} did not fail; not re-running it` };
    await runSteps(row, [step]);
    return summary(row);
  }

  return { handle, replay: (convId) => handle({ agent_id: agentId, conversation_id: convId }), retry, ledger, accounts };
}

module.exports = { STEPS, createReceiver };
