# Monitoring

PostHog is Bella's monitoring layer. The call ledger (a restricted spreadsheet) is the system of record. PostHog gets a copy of the facts as fixed codes, so I can chart, alert and review without exposing anyone's details.

## What gets sent

| Event | When | What it carries |
|---|---|---|
| `bella_call_completed` | Once per call the provider has verified | Outcome, duration, answered or not, practice type, objection theme, stage, script version, test or live |
| `bella_dial_failed` | A call the provider rejected or the dialer blocked | Reason code |
| `bella_touch` | Each call or email step in a sequence | Channel, step, status code |
| `bella_pipeline_error` | A call where a step failed | Error codes and step status codes |
| `bella_stage_changed` | An account moves to a new stage | Stage |
| `$exception` | Any pipeline error, for PostHog error tracking | Error type and code |
| `$ai_generation`, `$ai_trace` | Each live call | Model, tokens, cost, trace id |
| `bella_call_cost` | Each live call | Language model cost and voice cost |

Every field is either a number, a true/false, an opaque id, or a value from a fixed list. Anything outside the list becomes `OTHER`. Objection themes, for example, are one of seven codes (`incumbent`, `price`, `timing`, `send_info`, `authority`, `ai_suspicion`, `hard_no`).

**Never sent:** names, phone numbers, emails, transcripts, notes, or raw error messages. Raw errors can contain an address or a number, so they stay in the ledger and PostHog gets a code like `EMAIL_FAIL` or `VERIFICATION_FAILED`. See [`src/privacy.js`](../src/privacy.js).

**Checked:** [`queries/07_privacy_scan.sql`](../queries/07_privacy_scan.sql) looks for anything shaped like an email or phone number in Bella's events. On Dec 9, 2026 it found 0 in 104 events.

## Test and live never mix

A call counts as live only when it came from the live dialer. Anything unknown is treated as a test, and demo accounts are always tests. There's no date-based guessing. Every chart filters on this, so test calls never show up as results.

## Each fact is sent once

- Every event gets an id built from what it describes (for a call, the conversation id). Sending it again can't create a second copy.
- A sync log records what was sent.
- The sync runs on its own 15-minute timer, not inside the webhook, so analytics can never slow down or break call processing. Only one sync runs at a time, and lookups to the voice provider are capped per run.
- Every event carries the version of the sync code that sent it, so a change in the numbers can be tied to a release.

## Error tracking

Pipeline problems go to PostHog error tracking as exceptions, with the code as the message, so repeats group into one issue. On Dec 9 it caught a `VerificationError`: the voice provider rate-limited the check on one webhook. The call was recorded as unverified with no side effects, which is what the design is for. See [INCIDENTS.md](INCIDENTS.md).

## AI cost and tracing

Every live call sends its language model cost, voice cost and a trace. [`queries/03_trace_coverage.sql`](../queries/03_trace_coverage.sql) checks that calls, traces and cost records match. On the first live day: 11 calls, 11 traces, 11 cost records.

## AI reviewer

A PostHog self-driving reviewer reads new real-call results each day and suggests one change at a time. It's read-only, has a weekly spend cap, and skips the run when there are no new calls. I approve every change, and changes ship through the release steps in [TESTING.md](TESTING.md).

## Dashboards

- **Operations (private):** call funnel, outcomes, objections, pipeline errors.
- **Method:** how Bella is tested and monitored, without who she talks to. Its six charts are the queries in [`queries/`](../queries).

## Sync releases

| Version | Date | What changed |
|---|---|---|
| v1, v2 | Dec 8, 2026 | First versions |
| v3 | Dec 9, 2026 | After an outside AI code review: one call event per verified call, error codes instead of raw error text, real test/live tagging, no made-up timestamps, one sync at a time, capped provider lookups, failed dials tracked |
| v4 | Dec 9, 2026 | Second review pass: call facts frozen from the call's own record, test/live read from the stored environment, provider verification required, AI text fields reduced to fixed codes, sync moved to its own timer |

## Next

- Alerts for a weekday with no live calls during calling hours, and for any `VERIFICATION_FAILED`.
- Automatic replay for calls left unverified by a provider rate limit.
