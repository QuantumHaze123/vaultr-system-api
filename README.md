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
