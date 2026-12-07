# QueueCheck development evidence

- Codex assisted with implementation, type checking, automated browser tests, database schema design, and Sites deployment. The session does not expose the exact model identifier.
- The demo is synthetic. A campus pilot, office interviews, and verification against a connected Supabase project are pending.
- The GitHub Actions workflow runs the build and demo test suite. The optional Supabase test checks a staff update from an independent anonymous student session.

## Shared queue and staff accounts

- Codex added Sites sign-in, a server-side staff allowlist, and a durable D1 queue. The original Supabase configuration remains available for a separate campus deployment.
- Worker tests cover anonymous read access, staff authorization, input validation, and concurrent count updates. Playwright exercises the built Worker with independent staff and student browser sessions and test identities.

## Staff ID and password

- Codex redesigned the board and staff screens and implemented staff account creation, password sign-in, expiring sessions, and a login attempt limit.
- Worker tests cover account permissions, password verification, session revocation, login limits, and queue updates. Playwright covers the owner creating a staff ID, the staff account signing in, and a separate student session receiving changes.
