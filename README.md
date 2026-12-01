# QueueCheck

QueueCheck shows a single college office queue at `/` and staff controls at `/staff/`.

## Run the demo

Run `npm ci` and `npm run dev`. Open the student board and staff dashboard in two tabs of the same browser profile. Use **Enter demo dashboard** to edit the synthetic count and status. Demo changes persist locally and sync across tabs. The stale warning appears after 15 minutes.

## Connect a campus queue

1. Apply `supabase/schema.sql` once to a new Supabase project. Create staff users through Supabase Auth and manage their access using administrator-controlled `app_metadata.queue_staff = true`. Staff should sign in again after grants change. For a campus deployment, disable open registration in the project's Auth settings.
2. Copy `.env.example` to `.env.local` and enter the Supabase project URL and publishable key. Never use a service-role key in the client. The frontend reads through the Supabase API and subscribes to Postgres updates. The database authorizes writes and applies deltas atomically.
3. Run `npm run build` and serve `dist/` on a public static host with directory index support. Point the office QR code to the public site root.

## Verify

Run `npx playwright install chromium` and `npm test` for the demo flow. For a connected project, use two independent browser contexts and verify a signed-in staff update reaches an anonymous student. Repeat with a signed-in account lacking staff metadata and confirm the update is denied.

The optional integration test uses `QUEUECHECK_INTEGRATION_URL`, `QUEUECHECK_TEST_STAFF_EMAIL`, and `QUEUECHECK_TEST_STAFF_PASSWORD`. Point it at a dedicated test deployment because it changes the queue during the check.
