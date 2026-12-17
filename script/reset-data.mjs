#!/usr/bin/env node
/**
 * Reset every application table in the database EXCEPT the admin account.
 *
 * - `users`: only rows with role = SUPER_ADMIN survive (email, password,
 *   member code, referral code and session stay untouched).
 * - Admin-owned rows in `refresh_tokens`, `user_bank_accounts`, `wallets`
 *   and `wallet_transactions` are kept as well, so the admin stays logged in
 *   and keeps their wallet.
 * - Everything else (members, plans, plan versions, matrix, E-PINs, sales,
 *   commissions, withdrawals, settings and audit logs) is deleted.
 * - `typeorm_migrations` is never touched, so the schema history stays valid.
 *
 * Connection settings come from `backend/.env` (active, uncommented DB_*
 * values) and can be overridden with DB_HOST / DB_PORT / DB_USERNAME /
 * DB_PASSWORD / DB_DATABASE environment variables.
 *
 * Usage:
 *   node script/reset-data.mjs                # asks for confirmation
 *   node script/reset-data.mjs --yes          # no prompt (CI / cron)
 *   node script/reset-data.mjs --dry-run      # show row counts only
 *   node script/reset-data.mjs --reset-ids    # also reset AUTO_INCREMENT
 *
 * Runs on Windows, macOS and Linux (Node 18+). It uses the mysql2 driver
 * already installed in backend/node_modules — no mysql CLI required.
 */
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
const backendDir = path.join(rootDir, 'backend');
const require = createRequire(path.join(backendDir, 'package.json'));

/* ------------------------------------------------------------ CLI options */

const argv = process.argv.slice(2);
const known = new Set(['--yes', '-y', '--dry-run', '--reset-ids', '--help', '-h']);
const unknown = argv.filter((arg) => !known.has(arg));
if (unknown.length > 0) {
  console.error(`Unknown option(s): ${unknown.join(', ')}`);
  console.error('Run with --help for usage.');
  process.exit(2);
}
const YES = argv.includes('--yes') || argv.includes('-y');
const DRY_RUN = argv.includes('--dry-run');
const RESET_IDS = argv.includes('--reset-ids');

if (argv.includes('--help') || argv.includes('-h')) {
  console.log(`Reset every application table except the admin account.

Usage:
  node script/reset-data.mjs                ask for confirmation first
  node script/reset-data.mjs --yes          skip the prompt (CI / cron)
  node script/reset-data.mjs --dry-run      only show row counts
  node script/reset-data.mjs --reset-ids    also reset AUTO_INCREMENT counters
  node script/reset-data.mjs --help         show this message

Reads DB_* from backend/.env; DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD and
DB_DATABASE environment variables override the file.`);
  process.exit(0);
}

/* --------------------------------------------------------------- settings */

/** Rows owned by a user: kept only for surviving SUPER_ADMIN accounts. */
const USER_SCOPED_TABLES = ['refresh_tokens', 'user_bank_accounts', 'wallets', 'wallet_transactions'];

/** Data tables that are emptied completely. */
const FULL_WIPE_TABLES = [
  'audit_logs',
  'commission_reversals',
  'commissions',
  'epin_assignments',
  'epin_redemptions',
  'epins',
  'matrix_nodes',
  'matrix_placement_logs',
  'matrix_roots',
  'password_reset_tokens',
  'plan_memberships',
  'sales',
  'system_settings',
  'withdrawal_requests',
  'withdrawal_status_history',
  'withdrawal_settings',
];

/** Never touched: schema history (and `users`, handled separately). */
const PROTECTED_TABLES = [
  'typeorm_migrations',
  'plans',
  'plan_versions',
  'plan_level_commissions',
];

function readEnvFile(file) {
  const values = {};
  if (!existsSync(file)) return values;
  for (const rawLine of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#') || line.startsWith('//')) continue;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    values[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return values;
}

const envFile = readEnvFile(path.join(backendDir, '.env'));
const pick = (key, fallback) => process.env[key] ?? envFile[key] ?? fallback;

const db = {
  host: pick('DB_HOST', '127.0.0.1'),
  port: Number(pick('DB_PORT', 3306)),
  user: pick('DB_USERNAME', 'root'),
  password: pick('DB_PASSWORD', ''),
  database: pick('DB_DATABASE', 'sana-eic'),
};

/* ---------------------------------------------------------------- helpers */

const quote = (name) => `\`${name}\``;
const allTables = [...USER_SCOPED_TABLES, ...FULL_WIPE_TABLES];

async function countRows(connection, table) {
  const [rows] = await connection.query(`SELECT COUNT(*) AS total FROM ${quote(table)}`);
  return Number(rows[0].total);
}

async function confirm(question) {
  if (YES) return 'yes';
  if (!process.stdin.isTTY) return 'no-tty';
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(question)).trim().toLowerCase();
    return answer === 'reset' ? 'yes' : 'no';
  } finally {
    rl.close();
  }
}

/* ------------------------------------------------------------------- main */

async function main() {
  console.log('Sana EIC — data reset (admin is kept)');
  console.log(`Target: ${db.user}@${db.host}:${db.port}/${db.database}`);
  console.log(`Mode:   ${DRY_RUN ? 'dry run (no changes)' : 'delete everything except the admin'}`);
  console.log('');

  let connection;
  try {
    const mysql = require('mysql2/promise');
    connection = await mysql.createConnection({ ...db, connectTimeout: 8000 });
  } catch (error) {
    console.error(`Could not connect to MySQL: ${error.message}`);
    console.error('Check DB_HOST / DB_PORT / DB_USERNAME / DB_PASSWORD / DB_DATABASE in backend/.env');
    process.exitCode = 1;
    return;
  }

  try {
    const [adminRows] = await connection.query(
      'SELECT id, email, member_code FROM users WHERE role = ? ORDER BY id',
      ['SUPER_ADMIN'],
    );
    const adminIds = adminRows.map((row) => row.id);

    if (adminRows.length === 0) {
      console.log('WARNING: no SUPER_ADMIN account exists — every user row would be deleted.');
    } else {
      console.log(`Keeps:  ${adminRows.length} admin account(s)`);
      for (const admin of adminRows) {
        console.log(`        - ${admin.email} (${admin.member_code}, id ${admin.id})`);
      }
    }
    console.log(
      `Wipes:  ${FULL_WIPE_TABLES.length} tables fully, ` +
        `${USER_SCOPED_TABLES.length} tables (non-admin rows) and all non-admin users`,
    );
    console.log(`Skips:  ${PROTECTED_TABLES.join(', ')} (schema history)`);
    console.log('');

    if (DRY_RUN) {
      console.log('Row counts:');
      let total = 0;
      for (const table of [...allTables, 'users']) {
        const rows = await countRows(connection, table);
        total += rows;
        const label = table === 'users' ? 'users (incl. admin)' : table;
        console.log(`  ${label.padEnd(28)} ${String(rows).padStart(8)}`);
      }
      console.log(`  ${'total'.padEnd(28)} ${String(total).padStart(8)}`);
      console.log('\nDry run only — nothing was deleted.');
      return;
    }

    const answer = await confirm('Type "reset" to delete the data: ');
    if (answer === 'no-tty') {
      console.error('No interactive terminal available. Re-run with --yes to perform the reset.');
      process.exitCode = 1;
      return;
    }
    if (answer !== 'yes') {
      console.log('Cancelled — nothing was deleted.');
      return;
    }
    console.log('');

    const deleted = [];
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    try {
      await connection.query('START TRANSACTION');

      // Rows owned by users: keep only what belongs to a surviving admin.
      for (const table of USER_SCOPED_TABLES) {
        const [result] =
          adminIds.length > 0
            ? await connection.query(`DELETE FROM ${quote(table)} WHERE user_id NOT IN (?)`, [adminIds])
            : await connection.query(`DELETE FROM ${quote(table)}`);
        deleted.push([table, result.affectedRows]);
      }

      // Whole data tables.
      for (const table of FULL_WIPE_TABLES) {
        const [result] = await connection.query(`DELETE FROM ${quote(table)}`);
        deleted.push([table, result.affectedRows]);
      }

      // Members (and any other role) go; admins stay.
      const [userResult] = await connection.query(
        "DELETE FROM users WHERE role <> 'SUPER_ADMIN'",
      );
      deleted.push(['users (non-admin)', userResult.affectedRows]);

      await connection.query('COMMIT');
    } catch (error) {
      await connection.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      await connection.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    }

    if (RESET_IDS) {
      for (const table of [...FULL_WIPE_TABLES, 'users']) {
        await connection.query(`ALTER TABLE ${quote(table)} AUTO_INCREMENT = 1`);
      }
      console.log('AUTO_INCREMENT counters reset.\n');
    }

    console.log('Deleted rows:');
    for (const [table, rows] of deleted) {
      console.log(`  ${table.padEnd(28)} ${String(rows).padStart(8)}`);
    }
    const kept = await countRows(connection, 'users');
    console.log(`\nDone. ${kept} admin user row(s) kept. Re-run the seeder if you want demo data back:`);
    console.log('  npm run seed --prefix backend');
  } catch (error) {
    console.error(`\nReset failed and was rolled back: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await connection?.end().catch(() => {});
  }
}

main().catch((error) => {
  console.error(`Unexpected failure: ${error.message}`);
  process.exit(1);
});
