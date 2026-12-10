# Incidents

Real problems found in production, newest first. Each one says how it was caught, what fixed it, and what stops it from coming back.

### Dec 9, 2026: Bella hangs up on phone menus
- **Caught by:** reading the day's real calls.
- **Status:** open. Next fix: let her press keypad options and wait through a menu, tested on a branch with the real failed calls rebuilt as tests.

### Dec 9, 2026: a webhook couldn't be verified
- **Caught by:** PostHog error tracking (`VerificationError`).
- **What happened:** the voice provider rate-limited the verification check on one call.
- **Result:** the call was recorded as unverified and nothing ran, which is the intended behavior.
- **Status:** open. Next: automatic replay once the provider answers.

### Dec 9, 2026: one failed dial stalled the dialer
- **Caught by:** PostHog, when later calls stopped going out.
- **What happened:** a call that never connected stayed "in progress" at the provider, so the one-call-at-a-time rule kept waiting for it.
- **Fix:** traced and fixed the same day. The next call went out on schedule.

### Dec 9, 2026: voicemail relied on a field that was often blank
- **Caught by:** reading real calls.
- **Fix:** rewrote the voicemail so it works without that field. Shipped through a test branch.

### Dec 9, 2026: a receptionist's joke greeting, a long hold, a phone menu
- **Caught by:** reading real calls.
- **Fix:** each call was rebuilt as a permanent test. The fix passed 26 of 26 before the afternoon calls.

### Dec 9, 2026: two code reviews of the analytics sync
- **Caught by:** an outside AI code review before merge, then a second pass.
- **Found:** raw provider errors could carry an email or phone number into analytics, unverified calls could be counted as completed, and a call could be counted twice after a replay.
- **Fix:** sync v3 and v4 (see [MONITORING.md](MONITORING.md)). Now locked in by [privacy.test.js](../test/privacy.test.js).

### Dec 9, 2026: a shared analytics key on a public page
- **Caught by:** my own audit.
- **What happened:** my portfolio site and Bella used the same PostHog key, and the site's code is public.
- **Fix:** each got its own project and key. Bella's key was rotated and the old one now returns 401.

### Dec 9, 2026: a third-party app could write to all my repos
- **Caught by:** my own audit.
- **Fix:** suspended it. Only I commit.
