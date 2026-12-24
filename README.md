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

## Backend structure

The application starts in `src/main.ts`. The root module wires up feature modules and the global rate limiter. Controllers handle requests, services implement application rules, and repositories scope Prisma queries to the signed-in user.

| Feature | Routes |
| --- | --- |
| Auth | POST /auth/register, /auth/login, /auth/renew |
| Categories | GET and POST /vault/categories |
| Vault | GET and POST /vault, PATCH and DELETE /vault/:id |
| Notes | GET and POST /notes, PATCH and DELETE /notes/:id, POST /notes/:id/unlock |

The users module provides account lookups and password verification internally. Shared services handle encryption and hashing. Keep the existing environment keys when deploying this refactor. No database migration is needed.

Run `npm test` after generating Prisma Client. It builds the backend and checks module wiring, routes, session renewal, credential compatibility and note protection using temporary keys and isolated data. It does not start an HTTP listener.

## Local session security

Use the matching Vault-R web gateway. Nest listens on 127.0.0.1 and rejects browser-originated traffic. Keep FRONTEND_URL aligned with VAULT_WEB_ORIGIN (default http://localhost:3000). All gateway requests share a loopback rate limit. Never expose the API directly.

Access tokens last 15 minutes. Active sessions may renew for up to 24 hours. Logout invalidates the session and its renewals. The session registry is held in one process, so restarts require a fresh login. Multiple API workers would require a shared session registry and rate limiter.

Saved passwords are recoverable by the API. Protect the encryption key separately from database backups. Never log request bodies, tokens or decrypted entries.
