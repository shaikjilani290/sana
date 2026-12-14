# Continue here

## Current state (2026-12-13)

The platform runs locally and the main money flows are verified.

- Backend: NestJS on `127.0.0.1:3000`, MySQL `sana-eic` on `127.0.0.1:3307`.
- Frontend: Vite on `127.0.0.1:5173` with `/api` proxy to the backend.
- Database is migrated and seeded with development fixtures.
- `npm run test:e2e` passes 38/38 against `sana-eic-test`.
- `node script/smoke.mjs` passes 38/38 against the dev API.

## Start the system again

```bash
# MySQL: start your local instance on port 3307
cd backend && npm run start:dev      # or: npm run build && npm start
cd frontend && npm run dev
```

Note: this machine's shell exports `PORT=0`. Start the backend with `PORT=3000 node dist/main.js`
if the API picks a random port.

## Dev logins

- Admin: `admin@sana-eic.local` / `Admin@12345`
- Members: `demo1@sana-eic.local` â€¦ `demo20@sana-eic.local` / `Member@12345`

## Suggested next steps

1. Click through every admin and member page in a browser and fix any visual or data issues.
2. Test responsive layouts at 375, 768, 1024 and 1440 px.
3. Exercise the remaining report types and CSV exports.
4. Exercise the referral endpoints (`/referrals/*`).
5. Add a concurrent withdrawal test (two requests competing for the same balance).
6. Before production: set strong secrets, run migrations, and keep the payout flag off until operations are ready.

## Where things live

- Schema: `backend/src/database/migrations/1735000000000-InitialSchema.ts`
- Seed: `backend/src/database/seed.ts`
- Money helpers: `backend/src/common/money.ts`
- Matrix placement: `backend/src/matrix/matrix.service.ts`
- Commission engine: `backend/src/commissions/commission-engine.service.ts`
- Wallet writer: `backend/src/wallet/wallet.service.ts`
- Withdrawals: `backend/src/withdrawals/withdrawals.service.ts`
- Frontend routes: `frontend/src/App.tsx`
- e2e suite: `backend/test/app.e2e-spec.ts`

## Known environment notes

- The test suite drops and recreates all tables in `sana-eic-test`. It refuses to run against a database
  whose name does not end in `_test`.
- The dev MySQL used during this build lives outside the project at
  `C:\Users\jilan\Downloads\way2news\nowtelanganapride\.mysql-dev\data` and listens on port 3307.
  For a fresh machine, create the databases and point `backend/.env` at them.
