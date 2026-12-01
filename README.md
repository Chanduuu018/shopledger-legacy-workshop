# QueueCheck

QueueCheck shows the College Admin Office queue at `/` and staff controls at `/staff/`. Staff can add or remove one person, set the count, or mark the counter open, on break, or closed. The board shows a stale-data warning after 15 minutes without a staff update.

## Hosted demo

Open the [student board](https://queuecheck-campus.wanderingrose128.chatgpt.site) and [staff dashboard](https://queuecheck-campus.wanderingrose128.chatgpt.site/staff/). The current Site has owner-only access. Staff use Sign in with ChatGPT. QueueCheck checks the signed-in account against the server-side staff allowlist before each update. Changes persist in D1 and open student boards refresh every three seconds.

For a Sites deployment, run `npm run build:sites`. Apply the SQL migrations in `worker/migrations/` to the D1 binding and configure the comma-separated `QUEUECHECK_STAFF_EMAILS` runtime secret. Use the email addresses of the ChatGPT accounts authorized to operate the queue. Grant those staff access through the Site's sharing settings if it is private. Leave the allowlist in place if publishing the student board for anonymous visitors. The Worker relies on the trusted identity headers injected by Sites. Only use the Worker with that gateway or with an equivalent gateway that replaces incoming identity headers.

## Local demo

Run `npm ci` and `npm run dev`. Open the student board and staff dashboard in two tabs of the same browser profile. Use **Enter demo dashboard** to edit the synthetic queue. Local demo changes persist in that browser and sync between its tabs.

## Supabase deployment

1. Apply `supabase/schema.sql` once to a new Supabase project. Create staff users in Supabase Auth, and use administrator-controlled `app_metadata.queue_staff = true` to grant access. Staff should refresh their session after grants change. Disable open registration for a campus deployment.
2. Copy `.env.example` to `.env.local` and set the Supabase project URL and publishable key. The database authorizes writes and applies count changes atomically. The application subscribes to updates through Supabase Realtime.
3. Run `npm run build` and serve `dist/` on a static host with directory index support. Point the office QR code to the student board.

## Verify

Run `npm run test:worker`, then `npx playwright install chromium` and `npm test`. Playwright checks the local demo and the hosted Worker build using independent browser contexts and test identity headers. The optional Supabase integration test needs `QUEUECHECK_INTEGRATION_URL`, `QUEUECHECK_TEST_STAFF_EMAIL`, and `QUEUECHECK_TEST_STAFF_PASSWORD`. Use a test deployment because it changes the queue during the check.
