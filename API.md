# API reference

- Base URL: `http://127.0.0.1:3000/api/v1`
- Swagger UI: `http://127.0.0.1:3000/api/docs`
- Auth: `Authorization: Bearer <accessToken>`
- Errors: JSON `{ statusCode, error, message, details?, path, timestamp }`
- Lists: `{ data: [...], meta: { page, limit, total, totalPages } }`
- Money: integer paise as strings.

Roles: `SUPER_ADMIN` (admin console) and `MEMBER`.

## Health

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | Liveness (no prefix) |
| GET | `/ready` | Database check (no prefix) |

## Auth

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/auth/sponsor-lookup?code=` | Public sponsor preview |
| POST | `/auth/register` | Public. Returns tokens and user |
| POST | `/auth/login` | Public. Identifier = email, mobile or member code |
| POST | `/auth/refresh` | Rotates the refresh token |
| POST | `/auth/logout` | Revokes refresh token(s) |
| GET | `/auth/me` | Current profile |
| POST | `/auth/change-password` | Requires current password |

## Members and profile

| Method | Path | Role |
| --- | --- | --- |
| GET | `/members` | Admin. Search, status, plan filter |
| GET | `/members/:id` | Admin |
| PATCH | `/members/:id/status` | Admin. ACTIVE / SUSPENDED / BLOCKED / INACTIVE |
| GET | `/members/me/profile` | Member |
| PATCH | `/members/me/profile` | Member |
| GET | `/members/me/plans` | Member memberships and matrix nodes |

## Plans

| Method | Path | Role |
| --- | --- | --- |
| GET | `/plans` | Admin sees all; members see published |
| GET | `/plans/published-versions` | Enrollment options |
| POST | `/plans/preview` | Admin. Validate structure and preview capacity |
| POST | `/plans` | Admin. Create plan + version 1 draft |
| GET | `/plans/:id` | Admin |
| PATCH | `/plans/:id` | Admin. Non-structural fields only |
| POST | `/plans/:id/versions` | Admin. New draft version |
| POST | `/plans/:id/publish` | Admin. Publishes the draft, archives older versions |
| GET | `/plans/:id/versions` | Admin |

## Matrix and referrals

| Method | Path | Role |
| --- | --- | --- |
| GET | `/matrix/plans/:versionId/tree?depth=` | Admin. Tree, root node id, truncation flag |
| GET | `/matrix/my-tree/:versionId` | Member |
| GET | `/matrix/nodes/:nodeId/children` | Lazy expand |
| GET | `/matrix/stats/:versionId` | Capacity and fill stats |
| GET | `/referrals/direct` | Direct referrals |
| GET | `/referrals/team` | Team by level |
| GET | `/referrals/summary` | Member referral summary |
| GET | `/referrals/admin/:userId/tree` | Admin |

## E-PINs

| Method | Path | Role |
| --- | --- | --- |
| POST | `/pins/generate` | Admin. Raw PINs returned once, also revealable later |
| GET | `/pins/:id/reveal` | Admin. Returns the raw PIN (audited) |
| POST | `/pins/revoke` | Admin |
| GET | `/pins` | Admin inventory (no raw PINs) |
| GET | `/pins/counts` | Admin |
| GET | `/pins/history`, `/pins/assignment-history` | Admin (legacy assignment history) |
| GET | `/pins/export` | Admin CSV |
| GET | `/pins/my-pins` | Member |
| POST | `/pins/redeem` | Member. Atomic activation + placement |

## Sales and commissions

| Method | Path | Role |
| --- | --- | --- |
| GET | `/sales` | Admin |
| POST | `/sales` | Admin. Creates a PENDING sale |
| POST | `/sales/:id/verify` | Admin. Distributes level income |
| POST | `/sales/:id/refund` | Admin. Compensating reversal |
| POST | `/sales/:id/cancel` | Admin |
| GET | `/commissions` | Admin |
| GET | `/commissions/my-income` | Member |
| GET | `/commissions/my-summary` | Member |
| GET | `/commissions/summary/:userId` | Admin |
| POST | `/commissions/settle` | Admin. Legacy pending → available (new income is already available) |

Plan activation (`POST /pins/redeem`) pays income without any extra call: it runs the same commission
engine against the plan version's level table (base = plan price) and records the payout as an
auto-verified sale with invoice reference `ACT-<PIN reference>`. Those rows appear in `GET /sales` and
`GET /commissions` like any other sale; the sponsor sits at level 1 of the new member's placement.

## Wallet and withdrawals

| Method | Path | Role |
| --- | --- | --- |
| GET | `/wallet/balance` | Member |
| GET | `/wallet/transactions` | Member |
| GET | `/wallet/admin/members` | Admin |
| POST | `/wallet/admin/adjustments` | Admin. Audited credit/debit |
| GET | `/withdrawals/settings` | Member view |
| PATCH | `/withdrawals/settings` | Admin |
| GET | `/withdrawals/preview?amountPaise=` | Fee and net preview |
| POST | `/withdrawals` | Member. Holds funds |
| GET | `/withdrawals/my-requests` | Member |
| GET | `/withdrawals/my-summary` | Member |
| POST | `/withdrawals/:id/cancel` | Member |
| GET | `/withdrawals/admin` | Admin queue |
| GET | `/withdrawals/admin/stats` | Admin |
| GET | `/withdrawals/admin/export` | Admin CSV |
| GET | `/withdrawals/:id` | Detail |
| POST | `/withdrawals/:id/approve` | Admin |
| POST | `/withdrawals/:id/process` | Admin |
| POST | `/withdrawals/:id/reject` | Admin. Releases held funds |
| POST | `/withdrawals/:id/mark-paid` | Admin. Simulated unless the flag is on |

## Banking

| Method | Path | Role |
| --- | --- | --- |
| GET | `/banking/me` | Member |
| PUT | `/banking/me` | Member. Encrypts the account number |
| GET | `/banking/admin` | Admin |
| POST | `/banking/admin/:id/verify` | Admin |
| POST | `/banking/admin/:id/reject` | Admin |
| POST | `/banking/admin/:id/reveal` | Admin. Audited decryption |

## Dashboards, reports, settings, audit

| Method | Path | Role |
| --- | --- | --- |
| GET | `/dashboard/admin` | Admin live metrics |
| GET | `/dashboard/member` | Member metrics |
| GET | `/reports/overview` | Admin |
| GET | `/reports/wallets` | Admin |
| GET | `/reports/:type` | Admin |
| GET | `/reports/export` | Admin CSV |
| GET | `/settings/public` | Public subset |
| GET | `/settings` | Admin |
| PATCH | `/settings` | Admin. Platform name, PIN validity, feature flags |
| GET | `/audit-logs` | Admin |

## Common error codes

`INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`, `PIN_NOT_ASSIGNED`, `PIN_ALREADY_USED`, `ALREADY_ENROLLED`,
`MATRIX_FULL`, `SALE_ALREADY_VERIFIED`, `INSUFFICIENT_BALANCE`, `INVALID_STATUS_TRANSITION`,
`BANK_NOT_VERIFIED`, `DAILY_LIMIT_EXCEEDED`, `VALIDATION_ERROR`.
