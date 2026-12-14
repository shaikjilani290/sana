# Test report

Date: 2026-12-13. All results below were observed in this workspace.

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
| Auth | 8 | bad password, register, duplicate email, route guards, bad refresh, refresh rotation, `/auth/me`, password change |
| Plans | 5 | invalid level count, publish, structural edit refused, new version archives old, member listing |
| E-PINs and matrix | 9 | raw PIN only once, no raw PIN in listings, foreign PIN refused, activation, double redemption, second membership refused, BFS sponsor chain, `MATRIX_FULL` keeps PIN, parallel redemption only once |
| Sales and commissions | 6 | pending sale pays nothing, verify pays levels, duplicate verify no duplicates, skipped level not compressed, refund reversal, settle |
| Wallet and withdrawals | 5 | funding adjustment, bank required and verified, hold + overdraft refused, rejection releases funds, approve/process/mark-paid |
| Dashboards and system | 5 | admin metrics, member dashboard, reports, audit trail, health/ready |

Selected behaviours proven by the suite:

- `MATRIX_FULL` returns HTTP 409 and the unused PIN stays `UNUSED` and available to the next attempt.
- Two parallel redemptions of one PIN give exactly one 200 and one 409; only one membership exists.
- A suspended beneficiary produces a `SKIPPED` commission with amount recorded; the next level is still paid.
- A refund writes reversal entries and marks the sale `REFUNDED`; a second refund is refused.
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
