# QueueCheck

QueueCheck shows the College Admin Office queue at `/` and staff controls at `/staff/`. Staff can add or remove one person, set the count, or mark the counter open, on break, or closed. The board shows a stale-data warning after 15 minutes without a staff update.

## Hosted demo

Open the [student board](https://queuecheck-campus.wanderingrose128.chatgpt.site) and [staff dashboard](https://queuecheck-campus.wanderingrose128.chatgpt.site/staff/). The current Site has owner-only access. Staff use a QueueCheck staff ID and password. The owner signs in to the Site and selects **Set up a staff account** on the staff page to create an ID and password. On a public Site, the owner can use **Owner sign-in for account setup** to reach the same control. Staff passwords are salted and hashed. Staff sessions use secure cookies and expire after eight hours. Changes persist in D1 and open student boards refresh every three seconds.

For a Sites deployment, run `npm run build:sites`. Apply the SQL migrations in `drizzle/` to the D1 binding and set the `QUEUECHECK_AUTH_PEPPER` runtime secret to a persistent, randomly generated 32-byte value. Set `QUEUECHECK_STAFF_EMAILS` to the ChatGPT email addresses authorized to create staff accounts. Those addresses grant account management, while a QueueCheck staff session grants queue updates. On a private Site, reviewers and staff also need Site access. Account setup relies on trusted identity headers injected by Sites. Use the Worker with that gateway or an equivalent gateway that replaces incoming identity headers.

## Local demo

Run `npm ci` and `npm run dev`. Open the student board and staff dashboard in two tabs of the same browser profile. Use **Enter demo dashboard** to edit the synthetic queue. Local demo changes persist in that browser and sync between its tabs.

## Supabase deployment

1. Apply `supabase/schema.sql` once to a new Supabase project. Create staff users in Supabase Auth, and use administrator-controlled `app_metadata.queue_staff = true` to grant access. Staff should refresh their session after grants change. Disable open registration for a campus deployment.
2. Copy `.env.example` to `.env.local` and set the Supabase project URL and publishable key. To support short staff IDs, set `VITE_STAFF_EMAIL_DOMAIN` to the domain of the provisioned staff email addresses. The database authorizes writes and applies count changes atomically. The application subscribes to updates through Supabase Realtime.
3. Run `npm run build` and serve `dist/` on a static host with directory index support. Point the office QR code to the student board.

## Verify

Run `npm run test:worker`, then `npx playwright install chromium` and `npm test`. Playwright checks the local demo and the hosted Worker build using separate owner, staff, and student browser contexts. The owner uses a test identity to set up the staff account. The staff browser signs in with its ID and password. The optional Supabase integration test needs `QUEUECHECK_INTEGRATION_URL`, `QUEUECHECK_TEST_STAFF_EMAIL`, and `QUEUECHECK_TEST_STAFF_PASSWORD`. Use a test deployment because it changes the queue during the check.
