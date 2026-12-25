# Vaultr API

NestJS handles authentication and encryption. Prisma 6 connects to Supabase Postgres using the Session pooler on port 5432 for both the API and migrations. No local PostgreSQL or Docker service is needed.

## Connect a new Supabase database

1. Install dependencies with `npm install` and run `npm run db:generate`.
2. If .env is missing, copy .env.example to .env. Replace both secret placeholders with independent random values. Run `openssl rand -hex 32` twice. Preserve existing secrets when moving a vault. Losing ENCRYPTION_KEY makes existing encrypted entries unreadable.
3. In the [Supabase dashboard](https://supabase.com/dashboard), open your project and select Connect → Session pooler. Copy the URI with the password placeholder intact. Direct connection URIs also work if your network can reach the direct host over IPv6 or the project has IPv4 enabled.
4. On macOS or Linux run `npm run db:setup`. Paste the URI, press Return, then enter the raw database password. Both inputs are hidden. This applies pending migrations and saves only DATABASE_URL in .env after success. Restart the API with `npm run dev`.
5. For subsequent deployments set DATABASE_URL from the example with your actual host, role and percent-encoded password, then run `npm run db:deploy`. Use the same database role for setup and runtime. Keep credentials on the server.

The migration creates an empty vaultr schema with row-level security enabled. Keep this schema outside the Supabase Data API exposed schemas. The backend uses the table owner and enforces user ownership through NestJS. Existing public tables and data are not copied. Use a fresh target or review existing migrations before deployment. Reserve `db:migrate` for isolated development databases with shadow database support.

Development starter only. Do not store real credentials until security hardening and review.

## Owner-only registration

Set `VAULT_OWNER_ID` in the API environment to the UUID of your existing account in `vaultr.users.id`. Restart the API, sign in as that account and open `/owner/register` in the web app. Leave the setting empty to disable account creation. This is a server setting and must never be taken from a client request. An empty database needs an owner provisioned separately.

## Backend structure

The application starts in `src/main.ts`. The root module wires up feature modules and the global rate limiter. Controllers handle requests, services implement application rules, and repositories scope Prisma queries to the signed-in user.

| Feature | Routes |
| --- | --- |
| Auth | POST /auth/login, /auth/renew, owner-only POST /auth/register, authenticated GET /auth/registration |
| Categories | GET and POST /vault/categories |
| Vault | GET and POST /vault, PATCH and DELETE /vault/:id |
| Notes | GET and POST /notes, PATCH and DELETE /notes/:id, POST /notes/:id/unlock |

The users module provides account lookups and password verification internally. Shared services handle encryption and hashing. Keep the existing environment keys when deploying this refactor. No database migration is needed.

Run `npm test` after generating Prisma Client. It builds the backend and checks module wiring, routes, session renewal, credential compatibility and note protection using temporary keys and isolated data. It does not start an HTTP listener.

## Local session security

Use the matching Vault-R web gateway. Nest listens on 127.0.0.1 and rejects browser-originated traffic. Keep FRONTEND_URL aligned with VAULT_WEB_ORIGIN (default http://localhost:3000). All gateway requests share a loopback rate limit. Never expose the API directly.

Access tokens last 15 minutes. Active sessions may renew for up to 24 hours. Logout invalidates the session and its renewals. The session registry is held in one process, so restarts require a fresh login. Multiple API workers would require a shared session registry and rate limiter.

Saved passwords are recoverable by the API. Protect the encryption key separately from database backups. Never log request bodies, tokens or decrypted entries.

## Background calendar notifications

Run `npm run push:keys` once in the API directory after installing dependencies. Back up the private .vault-push.key securely and keep it stable across restarts. For a deployment, mount this file in the API working directory and set VAPID_SUBJECT to a monitored mailto: address. The local development default is mailto:admin@localhost. Apply the browser_push migration with `npm run db:deploy` and regenerate Prisma with `npm run db:generate`.

On localhost or HTTPS, use **Settings → Notifications → All notifications**. This switch controls calendar popups, the bell and browser alerts for the current account in this browser. Turning it off also stops snoozed notifications and unlinks the browser. Closing a tab or locking leaves background alerts enabled. Signing out pauses alerts until the same account signs back in. Unlinking removes that device’s delivery history.

Keep the API running with database and outbound HTTPS access. Nest checks every 30 seconds with a five-minute catch-up window for scheduler outages. After submission, the push service can retain scheduled alerts for up to 24 hours while the browser is offline. Test notifications expire after five minutes. Times follow the device timezone captured at enrollment. Re-enroll after changing time zones. Encrypted pushes include the alert type, time, opaque occurrence identifier and, for reminders, the title. Reminder titles can appear on the lock screen. Event titles and details remain private. The bell shows the last 30 accepted deliveries, with records purged after 30 days. Provider acceptance cannot guarantee display on a sleeping or muted device.

## Credential pagination

`GET /vault?page=1&limit=10` returns `{ items, page, limit, total, totalPages }`. Pages start at 1. The limit defaults to 10 and accepts 1 through 100. An out-of-range page resolves to the last available page. Empty results have page 1 and zero total pages.

Optional filters include `view` (all, passwords, favorites), `category`, `reused` (true or false), `order` (default, asc, desc), and `search`. Use `POST /vault/search` with the same parameters as JSON strings to keep search terms out of URLs. Searching encrypted usernames requires scanning the scoped usernames on the server. Normal page reads decrypt only the returned usernames. `GET /vault/summary` returns account totals and `GET /vault/emails` supplies saved email suggestions.

## Notes and calendar pagination

`GET /notes?page=1&limit=10` uses the same page format and size limits as credentials. Send private searches to `POST /notes/search` with string fields `search`, `page` and `limit`. Search reads encrypted notes in batches of up to 100 and skips protected bodies.

`GET /calendar/list?view=events&zone=Asia%2FManila&page=1&limit=10` accepts views `events`, `past`, `reminders`, `recurring` and `completed`. Calendar metadata is encrypted, so the server decrypts the user's calendar before computing occurrences, sorting and paging. The separate `alerts` array includes recent and imminent alerts across pages for the notification bell and snooze controls. The calendar grid and dashboard continue using `GET /calendar`.
