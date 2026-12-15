# Database

MySQL 8, schema created by one migration: `backend/src/database/migrations/1735000000000-InitialSchema.ts`.
`typeorm_migrations` holds the applied migration record.

## Tables

| Table | Purpose |
| --- | --- |
| `users` | Admins and members. Membership code (`SEIC` + 6 random digits), referral code, sponsor, status, password hash, login lock fields. |
| `refresh_tokens` | Hashed refresh tokens with rotation and revocation. |
| `user_bank_accounts` | Encrypted bank details, verification status, audit trail. |
| `plans` | Plan identity and product data. |
| `plan_versions` | Immutable matrix structure per version: width, height, mode, eligible amount, pool, status. |
| `plan_level_commissions` | One income row per level of a version (fixed paise and/or percentage). |
| `plan_memberships` | A member's active position in a plan version. Unique per (user, version). |
| `epins` | Activation PINs. Stores `pin_hash` and `pin_last4` only. |
| `epin_assignments` | Legacy assignment history (from member → to member). No longer written: PINs are no longer assigned. |
| `epin_redemptions` | One row per successful redemption. |
| `matrix_roots` | One virtual, non-earning root node per plan version. |
| `matrix_nodes` | Placement tree. Unique per membership and unique (parent, position). |
| `matrix_placement_logs` | Placement history: strategy, sponsor membership, depth, position. |
| `sales` | Product sales (`PENDING` until verified) and auto-verified plan-activation records with invoice `ACT-<PIN reference>`. |
| `commissions` | Level income rows per sale, level, beneficiary. |
| `commission_reversals` | Compensating reversal records for refunded sales. |
| `wallets` | One wallet per user with five money buckets. |
| `wallet_transactions` | Immutable ledger. Before/after balances, idempotency key. |
| `withdrawal_settings` | Single policy row (limits, fees, allowed days, flags). |
| `withdrawal_requests` | Withdrawal lifecycle with bank snapshot and payout data. |
| `withdrawal_status_history` | Status transition log. |
| `system_settings` | Platform name, PIN validity, support email, feature flags (JSON values). |
| `audit_logs` | Actor, action, entity, metadata, IP, user agent. |

## Money rules

- All money is an integer number of **paise** in a `BIGINT` column. No floating point is used for finance.
- Percentages are stored as `DECIMAL(9,4)`. In code a percentage is a basis-point scale of
  `PERCENT_UNIT = 1_000_000` (100% = 1,000,000). Percentage commissions use
  `applyBasisPoints(amount, basisPoints)` with an integer divisor.
- Fixed withdrawal charges are stored as whole paise. Percentage charges are stored as percent and converted
  with `decimalToInteger()`.
- API responses return money as strings (for example `"100000"` = ₹1,000.00) so JavaScript never loses
  precision. The frontend formats them with `frontend/src/lib/format.ts`.

## Key constraints

- `plan_versions` are immutable after publishing; the service refuses structural edits.
- `matrix_nodes`: unique `membership_id`, unique (`parent_id`, `position`), and one system root per version.
- `commissions`: a sale, level and beneficiary combination cannot be paid twice.
- `wallet_transactions.idempotency_key` is unique.
- `plan_memberships`: unique (`user_id`, `plan_version_id`).
- `sales.invoice_reference` is unique.
- `epins.pin_hash` is unique.

## Reset a development database

```bash
# remove fixtures, then reseed
mysql -h 127.0.0.1 -P 3307 -u sana-eic-app -p sana-eic -e "SET FOREIGN_KEY_CHECKS=0;"
# drop the tables (or drop and recreate the database), then:
cd backend
npm run migration:run
npm run seed
```
