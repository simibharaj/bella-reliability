# Testing

Bella has two kinds of tests: production self-tests for the code around her, and conversation tests for the agent herself.

## Production self-tests

Each suite builds a throwaway copy of the spreadsheet, swaps every outside service (voice provider, CRM, email) for a mock, and runs on a fake clock. Test calls can only ring one approved test line. Nothing touches live records.

Last full run: **Dec 9, 2026, 9:53 PM ET. 67 passed, 0 failed.**

### Webhook pipeline and security (31 of 31 passed)

What happens after a call: the webhook is verified, every step runs once, failures stay visible, and one account can never touch another. Entry point: `testFakeCall`.

- Unknown account cannot start a call (provider never contacted)
- Do-not-contact account cannot start a call (provider never contacted)
- Legacy Sheet call-link path goes through the same guard
- Valid call dials once, only the approved test number, only that account context
- Same request_id returns the original result and never dials again
- A second call is blocked while the first call is still live
- Verified event runs every step once with a receipt per step (webhook body carried only ids)
- Memory and next-call plan change on that account only
- A promise is never recorded as sent; what_was_sent says drafted, not sent
- Next-call variables read Gmail and tell Bella the follow-up is drafted, not sent
- Replayed event creates no duplicate log row, Apollo call, draft or memory change
- Call request is marked COMPLETED after its webhook
- Older out-of-order event cannot overwrite newer memory or plan
- Partial failure (Apollo outage) stays visible and ok is false
- Explicit retry re-runs only the failed step
- Retrying a step that already succeeded is refused
- Report refresh failure is recorded and reported, not swallowed
- A call with no saved plan replaces the old plan instead of reusing it
- Missing agent_id is rejected and nothing is written
- Wrong agent_id is rejected and nothing is written
- Event for a conversation ElevenLabs does not have is rejected, nothing written
- Provider outage: event recorded as UNVERIFIED with no effects, then processed on replay
- Forged webhook fields cannot redirect effects to another account
- Account B cannot read account A conversation, transcript, audio or draft
- Same-day call is refused before the provider is contacted
- A callback asked for today is allowed; plans that only mention today are not
- Signed API rejects bad signature, stale timestamp, replayed nonce and unsigned calls
- Timeout never redials; reconcile finds the call that did happen
- Timeout with no call found ends as NOT_PLACED after 5 minutes, still no redial
- Provider rejection is shown as FAILED with the error, and not retried
- Do-not-contact with no email still logs DNC on the account's known CRM contact; plan cleared; sent status kept

### Live dialer guardrails (15 of 15 passed)

What has to be true before a live call goes out. Entry point: `testLive`.

- Phone check: real US main lines only; fictional, short and the test cell are refused
- Live calls OFF (default): dialer does nothing, a live request is blocked, provider never contacted
- ON but 8:00am: outside calling hours, nothing dialed, no Call Requests rows written
- ON but Saturday: nothing dialed
- 10:30am Tuesday: plans the day, then dials ONE practice main line (not the test cell) with only that account loaded
- Single flight: while that call is live, the next run waits and writes nothing
- Next runs call other offices only: never the same office twice in a day, never CA, no-state, or unenrolled
- Closed days: an office closed on Tuesdays is skipped on Tuesday
- Time zones: Tennessee (Central) is skipped at 10:45am Eastern, then called at 11:15am Eastern (10:15 there)
- Blocked states, missing state and unenrolled accounts: live requests are refused before the provider
- Same office the same day: a direct live request to the other person there is refused
- Daily limit: once reached, the dialer stops for the day
- Test calls still ring only the test cell, even with live calls on
- Off switch: setting LIVE_CALLS to off stops the very next run
- Every live call went to a practice main line; every test call went to the test cell

### Follow-up sequence (21 of 21 passed)

The calls and emails that follow a first call, and the limits on them. Emails are drafted, never sent automatically. Entry point: `testCadence`.

- SetupCadence adds 13 account columns and 5 tabs, and never overwrites a filled tab
- Date reader: weekday, month, holidays, next week, in two weeks; ignores "may want"
- Preview changes nothing: no drafts, no Touch Log rows, no account edits, no calls
- Day 1: Florida office gets one call (first person), second person waits; never dials
- Day 1: California is email only; first email drafted from the front desk template, clean, with opt-out
- Day 1: second person at the same office waits a day for email; missing state and capped person wait
- Any-client template fills in; a blank proof point drops its sentence instead of leaving a gap
- Due Today tab lists every line
- A blocked state cannot be called, even in test mode (provider never contacted)
- Call details carry today's touch at the top of the plan; first call = no voicemail
- First call reaches voicemail: no message, sequence moves, same-day first email drafted
- Second person at the same office cannot be called the same day
- Day 8: second call due with one voicemail allowed; a call nobody made becomes MISSED and the email goes
- Voicemail left on call 2: recorded once, voicemail email replaces E2, no more voicemails this sequence
- "Try us again in March": ENGAGED from Mar 1, rest of the office on hold, follow-up uses POST_INFO
- Office on hold: no calls and nothing in Due Today until the date they gave
- Do not contact from one person stops the whole office (calls and emails)
- "Not interested, try after the new year": rests until Jan 4 and holds the rest of the office
- Weekends and office holidays: nothing scheduled, nothing drafted
- Email-only sequence ends after 3 emails and rests 90 days
- No real number was ever dialed: every placed call went to the approved test number

## Conversation tests

The agent is tested with simulated calls in the voice platform before any change to her instructions or settings goes live.

- **Real failures become tests.** When a live call goes wrong, I rebuild it as a test: a phone menu she couldn't get through, a long hold, a receptionist who answered with a joke. The Dec 9 midday fix passed 26 of 26 before the afternoon calls.
- **Fix the test when the test is wrong.** One test failed because it had the wrong office name in it. I fixed the test, not the agent.
- **Newest isn't automatically better.** I tried the newest model with every setting maxed. It scored 27 of 32 against 29 of 32 for the live setup, so it didn't ship.
- **Tests cost money, so they're targeted.** Changed tests run first, once, with cheaper models playing the caller and the judge. The full suite runs before a merge.

## Release steps

1. Read the real calls and find what went wrong.
2. Rebuild the failure as a test.
3. Make the change on a branch of the agent, never on the live version.
4. Run the tests that cover the change, then the suite.
5. Merge. The previous version is kept for a one-step rollback.
6. Check the next real calls in PostHog before calling it done.

## Tests in this repo

[`test/`](../test) has runnable versions of the core controls (40 tests, `npm test`). Their names match the production tests above where they cover the same rule.
