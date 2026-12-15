# Progress

Last updated: 2026-12-13.

Status legend:

- **VERIFIED** — implemented and proven by automated tests and/or a live check in this workspace.
- **IMPLEMENTED BUT UNVERIFIED** — code is complete and compiles, but no end-to-end run was done for it.
- **PARTIAL** — some behaviour is missing or only simulated on purpose.
- **NOT STARTED** — no code.

## Backend

| Module | Status | Evidence |
| --- | --- | --- |
| Health and readiness | VERIFIED | `/health` and `/ready` checked live and in e2e |
| Auth, JWT, refresh rotation, RBAC | VERIFIED | 8 e2e tests, live login |
| Members and profile | VERIFIED | e2e registration, guard checks, status change; member IDs are `SEIC` + 6 random digits (e2e asserts the format); migration `1797200000000-MemberCodeSeic` rewrites legacy `MEM…` codes |
| Plans, validation, versions, immutability | VERIFIED | 5 e2e tests, structural edit refused, version archive proven |
| Deterministic BFS matrix + root per version | VERIFIED | e2e sponsor chain, `MATRIX_FULL`, tree query |
| E-PIN generate / reveal / revoke / redeem | VERIFIED | e2e raw reveal, single-use, double and parallel redemption |
| Referrals | IMPLEMENTED BUT UNVERIFIED | Services and routes compile; not exercised by tests |
| Sales verification | VERIFIED | e2e pending/verify/duplicate/refund |
| Level income engine, skipped levels, reversals | VERIFIED | e2e amounts, skip reason, compensation, immediate availability |
| Plan-activation income (referral + level) | IMPLEMENTED | e2e asserts the `ACT-<pin>` sale, level 1 = sponsor, exact available-balance deltas and that nothing is left pending; not executed locally (no reachable MySQL) |
| Wallet ledger and idempotency | VERIFIED | e2e hold/release/paid and adjustments |
| Withdrawals lifecycle | VERIFIED | e2e request, overdraft, reject, approve, process, paid |
| Banking encryption and verification | VERIFIED (API) | e2e save + verify; reveal not exercised |
| Admin and member dashboards | VERIFIED (API) | e2e and live admin dashboard |
| Reports and CSV export | PARTIAL | Overview tested; other report types and CSV output not exercised |
| Audit log | VERIFIED | e2e checks critical actions are recorded |
| Settings | VERIFIED | e2e settings update (PIN validity); income has no setting — it is always immediate |
| Swagger | VERIFIED | `/api/docs` returned 200 |

## Frontend

| Area | Status | Evidence |
| --- | --- | --- |
| Design system and UI kit | VERIFIED | Used by rendered pages; ref-forwarding fixed and login works |
| Login and route guards | VERIFIED | Real browser login reached `/admin` |
| Admin dashboard | VERIFIED (visual) | Screenshot `screenshots/admin-dashboard.png`, live totals |
| Admin members, plans, pins, network, finance, system pages | IMPLEMENTED BUT UNVERIFIED | Compile and build pass; not all viewed or clicked |
| Member dashboard, plans, network, income, withdraw, account | IMPLEMENTED BUT UNVERIFIED | Compile and build pass; not viewed |
| Matrix tree interaction (zoom, pan, expand) | IMPLEMENTED BUT UNVERIFIED | Not exercised in a browser |
| Responsive layouts | IMPLEMENTED BUT UNVERIFIED | Only desktop viewport checked |

## Deliberate limits

- Payouts are simulated while `REAL_MONEY_PAYOUTS_ENABLED=false`. This is a feature flag, not a bug.
- No email or SMS delivery is configured.
- No gateway, KYC or automatic bank payout integration is included.

## Verification summary

- Backend build: pass.
- Frontend type check and production build: pass.
- Jest e2e against real MySQL: 38/38 pass.
- Live HTTP smoke: 38/38 pass.
- Browser: login and admin dashboard verified.
