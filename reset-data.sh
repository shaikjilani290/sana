#!/usr/bin/env bash
# Reset all data in the application database except the admin user.
# Every table is emptied; in `users` only SUPER_ADMIN rows are kept.
# The connection is read from backend/.env (active, uncommented DB_* values),
# so this works both locally and on the Linux VPS.
set -euo pipefail
cd "$(dirname "$0")"

ENV_FILE="backend/.env"
getv() {
  grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d '=' -f2- | sed -e 's/^"//' -e 's/"$//' -e 's/\r$//'
}

DB_HOST=$(getv DB_HOST)
DB_PORT=$(getv DB_PORT)
DB_USERNAME=$(getv DB_USERNAME)
DB_PASSWORD=$(getv DB_PASSWORD)
DB_DATABASE=$(getv DB_DATABASE)

mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USERNAME" -p"$DB_PASSWORD" "$DB_DATABASE" -e 'SET FOREIGN_KEY_CHECKS=0; DELETE FROM user_bank_accounts; DELETE FROM refresh_tokens; DELETE FROM plans; DELETE FROM plan_versions; DELETE FROM plan_level_commissions; DELETE FROM plan_memberships; DELETE FROM epins; DELETE FROM epin_assignments; DELETE FROM epin_redemptions; DELETE FROM matrix_nodes; DELETE FROM matrix_roots; DELETE FROM matrix_placement_logs; DELETE FROM sales; DELETE FROM commissions; DELETE FROM commission_reversals; DELETE FROM wallets; DELETE FROM wallet_transactions; DELETE FROM withdrawal_settings; DELETE FROM withdrawal_requests; DELETE FROM withdrawal_status_history; DELETE FROM system_settings; DELETE FROM audit_logs; DELETE FROM users WHERE role <> "SUPER_ADMIN"; SET FOREIGN_KEY_CHECKS=1;'
