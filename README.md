# VAULTR backend

Independent backend application.

Copy `.env.example` to `.env`, replace JWT_SECRET and ENCRYPTION_KEY with secure random values, then run `docker compose up -d`, `npm install`, `npm run db:migrate -- --name init`, and `npm run start:dev`.

Development starter only. Do not store real credentials until security hardening and review.
