# Security

Each risk, the control for it, and the test that proves it. Test names match [TESTING.md](TESTING.md). Where this repo has a runnable version, it's linked.

| Risk | Control | Proven by |
|---|---|---|
| Someone forges a post-call webhook | The webhook body is only a pointer. Every event is checked against the voice provider's own record, and the agent id must match. | Missing agent_id is rejected; Wrong agent_id is rejected; Event for a conversation the provider does not have is rejected ([receiver.test.js](../test/receiver.test.js)) |
| A forged field sends effects to the wrong account | The account comes from what the provider stored when the call started, never from the webhook body. | Forged webhook fields cannot redirect effects to another account |
| One practice's data leaks into another's call | Before a call, only that account's row is loaded. Nothing account-specific goes into shared knowledge. | Account B cannot read account A conversation, transcript, audio or draft; Memory and next-call plan change on that account only |
| A replayed or duplicate event runs twice | One ledger row per conversation with a receipt per step. Call requests are idempotent. | Replayed event creates no duplicate log row, Apollo call, draft or memory change; Same request_id returns the original result and never dials again |
| The provider is down or rate-limited | The event is recorded as unverified and nothing runs until it can be verified. | Provider outage: event recorded as UNVERIFIED with no effects, then processed on replay |
| Someone calls the private dashboard API | HMAC-SHA256 signed requests with a 5-minute timestamp window and single-use nonces, compared in constant time. Pairing a new client opens a one-time, 5-minute window. No endpoint returns a secret. | Signed API rejects bad signature, stale timestamp, replayed nonce and unsigned calls ([signedRequest.test.js](../test/signedRequest.test.js)) |
| The dialer calls too much, at the wrong time, or the wrong number | A kill switch (off by default), weekday calling windows in the practice's own time zone, a daily cap, a stop after 3 failed calls, one call per office per day, one call at a time, main lines only, email-only states, closed days, do-not-contact for the whole office. | 15 live dialer tests ([dialGuard.test.js](../test/dialGuard.test.js)) |
| A test call reaches a real practice | Test calls can only ring one approved test line, even with live calls on. | Test calls still ring only the test cell, even with live calls on; No real number was ever dialed: every placed call went to the approved test number |
| Private data reaches analytics | Fixed codes and allowlisted fields only. Raw errors stay in the restricted ledger. | [privacy.test.js](../test/privacy.test.js); a pattern scan of every event in PostHog (0 of 104 flagged) |
| Fake events pollute the numbers | Bella's analytics key lives only on the server. Each product has its own PostHog project and key. An ingestion filter drops events that don't come from my systems. | Old shared key returns 401 after rotation |
| Unreviewed code reaches my repos | Only I commit. A third-party app that had write access to all my repos is suspended. | Commit history |
| Secrets end up in code | Keys live in the platform's secret store, never in code or logs. This repo is scanned on every push. | [repoHygiene.test.js](../test/repoHygiene.test.js) |

## Honesty on the call

- Bella says the call is recorded.
- She doesn't open by announcing she's an AI, and she never denies it if asked.
- A do-not-contact request from anyone at an office stops all calls and emails to that office.
- In states with stricter rules for automated calls, she only emails.
- Follow-up emails are drafted, not sent automatically, and every template has an opt-out.

## Not in this repo, on purpose

Prompts, call scripts, practice lists, phone numbers, emails, transcripts, keys, account ids and deployment ids.
