# Test report

Date: 2026-12-13 (builds and type checks re-verified 2026-12-15).

> The last full e2e run recorded below predates the PIN reveal, assignment removal and
> plan-activation income changes. The suite now contains 45 tests and has **not** been re-executed in
> this workspace, because no MySQL instance is reachable from it. Backend lint + build and frontend
> type check + production build all pass after those changes.

## Builds and type checks

| Check | Command | Result |
| --- | --- | --- |
| Backend compile | `cd backend && npm run build` | Passed |
| Backend type check | `npx tsc --noEmit -p tsconfig.build.json` | Passed (earlier run) |
| Frontend type check | `cd frontend && npx tsc --noEmit` | Passed |
| Frontend production build | `cd frontend && npx vite build` | Passed (2300 modules, `dist/` written) |

## Automated end-to-end suite (real MySQL)

`cd backend && npm run test:e2e`

- Database: `sana-eic-test` on `127.0.0.1:3307`. The suite drops all tables, re-runs migrations and seeds
  its own admin, sponsor and members through the HTTP API.
- Result: **38 tests passed, 0 failed**, about 47 s.

Coverage by area:

| Area | Tests | Checks |
| --- | --- | --- |
| Auth | 8 | bad password, register (member ID matches `SEIC` + 6 random digits), duplicate email, route guards, bad refresh, refresh rotation, `/auth/me`, password change |
| Plans | 5 | invalid level count, publish, structural edit refused, new version archives old, member listing |
| E-PINs and matrix | 12 | raw PIN only once, no raw PIN in listings, reveal + member 403, unknown PIN refused, activation, double redemption, second membership refused, BFS sponsor chain, `MATRIX_FULL` keeps PIN, parallel redemption only once, activation income to the upline |
| Sales and commissions | 6 | pending sale pays nothing, verify pays levels immediately available, duplicate verify no duplicates, skipped level not compressed, refund reversal, no pending left for settle |
| Wallet and withdrawals | 5 | funding adjustment, bank required and verified, hold + overdraft refused, rejection releases funds, approve/process/mark-paid |
| Dashboards and system | 5 | admin metrics, member dashboard, reports, audit trail, health/ready |
| Registration without a sponsor | 4 | inactive and unsponsored with no position or income, blank sponsor code, invalid sponsor code, system-root placement |

Selected behaviours proven by the suite:

- `MATRIX_FULL` returns HTTP 409 and the unused PIN stays `UNUSED` and available to the next attempt.
- Two parallel redemptions of one PIN give exactly one 200 and one 409; only one membership exists.
- Redeeming an E-PIN writes an auto-verified `ACT-<PIN>` sale and credits level 1 to the sponsor (referral
  income), levels 2 and 3 to the upline, with each wallet growing by exactly the credited amount.
- Every commission lands **available immediately**: no commission row is left `PENDING`, the wallet's
  pending balance stays `0`, and `POST /commissions/settle` returns `settled: 0`.
- A suspended beneficiary produces a `SKIPPED` commission with amount recorded; the next level is still paid.
- A refund writes reversal entries and marks the sale `REFUNDED`; a second refund is refused; the
  beneficiary's pending balance then equals exactly the commissions still pending for them.
- Held balance moves to zero only after the payout is marked paid.

## Live HTTP smoke test

`node script/smoke.mjs` against the running dev API with the seeded database: **38 checks passed, 0 failed**.
It covers login, guards, dashboard, plans, registration, PIN generate/reveal/redeem, reuse refusal,
sale verification, commission creation, matrix tree, withdrawal preview, overdraft refusal,
reports, audit and refusal of structural plan edits.

## Browser check

The app was opened in Chromium at `http://127.0.0.1:5173`.

- Login page rendered.
- A real login as `admin@sana-eic.local` reached `/admin`.
- The dashboard showed live values from MySQL (`23` members, `10` verified sales, `₹13,600.00`).
- Screenshot: `screenshots/admin-dashboard.png`.

Bug found and fixed during this check: the `TextInput` and `SelectField` components did not forward refs, so
React Hook Form could not register the login fields. Both now use `forwardRef`.

## Not verified

- Not every admin/member page was clicked through; only the login and admin dashboard were viewed in a browser.
- Only desktop viewport was used; responsive layouts were not checked screen by screen.
- No load, stress or security scan was run.
- MySQL concurrency was tested only for double PIN redemption, not for simultaneous withdrawals.
