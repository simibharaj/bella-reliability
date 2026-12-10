# Bella reliability

![tests](https://github.com/simibharaj/bella-reliability/actions/workflows/tests.yml/badge.svg)

How I test, monitor and secure Bella, my AI voice agent for healthcare business development.

Bella places real phone calls to independent healthcare practices, so I run her like a production system. Every change is tested before it ships, every live call is traced, every error is caught as a code, and private data never leaves the call system.

This repo shows the method. It doesn't include her prompts, call scripts, practice lists, contact details or keys.

## Latest results (Dec 9, 2026, Bella's first live day)

| Check | Result |
|---|---|
| Production self-tests (sandbox copy of the data, mocked providers) | **67 of 67 passed** |
| &nbsp;&nbsp;Webhook pipeline and security | 31 of 31 |
| &nbsp;&nbsp;Live dialer guardrails | 15 of 15 |
| &nbsp;&nbsp;Follow-up sequence | 21 of 21 |
| Conversation tests before the Dec 9 midday fix shipped (3 rebuilt from real failed calls) | 26 of 26 |
| Live calls traced end to end in PostHog | 11 of 11 |
| Bella events in PostHog that look like an email or phone number | 0 of 104 |

The production code runs on Google Apps Script and stays private. The [`src/`](src) folder has reference versions of four of its controls in plain Node.js, and [`test/`](test) has the tests that prove them. GitHub Actions runs them on every push.

## How a call flows

```mermaid
flowchart LR
  G[Dial guard<br/>kill switch, hours, caps] --> C[Live call]
  C --> W[Post-call webhook]
  W --> V{Verify with<br/>the provider}
  V -- can't verify --> U[Recorded UNVERIFIED<br/>no side effects, replay later]
  V -- verified --> L[Ledger<br/>one row per call, receipt per step]
  L --> M[Account memory<br/>and next-call plan]
  L --> P[PostHog<br/>fixed codes only]
  P --> D[Dashboards, error tracking,<br/>AI cost and traces]
  P --> R[Daily AI reviewer<br/>suggests one change]
  R --> A[I approve] --> B[Test branch] --> T[Tests pass] --> C
```

## What's here

| | |
|---|---|
| [docs/TESTING.md](docs/TESTING.md) | Every production test by name, and how agent changes get tested before release |
| [docs/MONITORING.md](docs/MONITORING.md) | What goes to PostHog, how test and live are kept apart, dashboards and alerts |
| [docs/SECURITY.md](docs/SECURITY.md) | Each risk, the control for it, and the test that proves the control works |
| [docs/INCIDENTS.md](docs/INCIDENTS.md) | Real problems found in production and how each was fixed |
| [src/](src) and [test/](test) | Reference controls: privacy allowlist, signed requests, dial guard, webhook receiver |
| [queries/](queries) | The PostHog SQL behind my monitoring dashboard |

## Run the tests

Node 20 or newer, no dependencies:

```
npm test
```

One of the tests scans this whole repo and fails if it finds a real-looking phone number, email address, key or production id.

## How a change ships

1. Read the real calls and find what went wrong.
2. Turn the failure into a test.
3. Make the change on a test branch. Run the tests that cover it.
4. Merge only when they pass. The previous version stays ready for a one-step rollback.
5. Check the next real calls in PostHog.

An AI reviewer in PostHog reads each day's call results and suggests one change at a time. It can't ship anything. I approve every change, and every commit in my repos is mine.

Built by [@simibharaj](https://github.com/simibharaj).
