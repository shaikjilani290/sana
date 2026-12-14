import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { badRequest } from '../common/api-error';
import { toPaise } from '../common/money';

export type ReportType = 'members' | 'commissions' | 'withdrawals' | 'pins' | 'sales';

export interface ReportQuery {
  from?: string;
  to?: string;
  status?: string;
}

@Injectable()
export class ReportsService {
  constructor(private readonly dataSource: DataSource) {}

  async overview() {
    const [memberRows, walletRow, planRows, commissionRows, withdrawalRows, salesRows] = await Promise.all([
      this.dataSource.query(
        `SELECT status, COUNT(*) AS count FROM users WHERE role='MEMBER' GROUP BY status`,
      ),
      this.dataSource.query(
        `SELECT COALESCE(SUM(available_balance_paise),0) AS available,
                COALESCE(SUM(pending_balance_paise),0) AS pending,
                COALESCE(SUM(held_balance_paise),0) AS held,
                COALESCE(SUM(total_withdrawn_paise),0) AS withdrawn
         FROM wallets`,
      ),
      this.dataSource.query(
        `SELECT p.id, p.name, p.code, p.status,
                (SELECT COUNT(*) FROM plan_memberships m WHERE m.plan_id = p.id) AS members
         FROM plans p ORDER BY p.created_at ASC`,
      ),
      this.dataSource.query(
        `SELECT status, COUNT(*) AS count, COALESCE(SUM(amount_paise),0) AS total
         FROM commissions GROUP BY status`,
      ),
      this.dataSource.query(
        `SELECT status, COUNT(*) AS count, COALESCE(SUM(amount_paise),0) AS total
         FROM withdrawal_requests GROUP BY status`,
      ),
      this.dataSource.query(
        `SELECT status, COUNT(*) AS count, COALESCE(SUM(gross_amount_paise),0) AS gross,
                COALESCE(SUM(eligible_net_amount_paise),0) AS eligible
         FROM sales GROUP BY status`,
      ),
    ]);

    const indexed = (rows: { status: string }[]) => {
      const map: Record<string, Record<string, string>> = {};
      for (const row of rows as Record<string, string>[]) map[row.status] = row;
      return map;
    };

    return {
      members: indexed(memberRows),
      wallets: (walletRow as Record<string, string>[])[0] ?? {},
      plans: planRows,
      commissions: indexed(commissionRows),
      withdrawals: indexed(withdrawalRows),
      sales: indexed(salesRows),
    };
  }

  private buildReport(type: ReportType, query: ReportQuery): { sql: string; params: unknown[] } {
    const params: unknown[] = [];
    const filters: string[] = [];
    if (query.status) {
      filters.push('status = ?');
      params.push(query.status);
    }

    const dateColumn = (() => {
      switch (type) {
        case 'members':
          return 'u.created_at';
        case 'commissions':
          return 'c.created_at';
        case 'withdrawals':
          return 'w.requested_at';
        case 'pins':
          return 'e.created_at';
        case 'sales':
          return 's.created_at';
      }
    })();

    if (query.from) {
      filters.push(`${dateColumn} >= ?`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`${dateColumn} <= ?`);
      params.push(query.to);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    switch (type) {
      case 'members':
        return {
          sql: `SELECT u.member_code AS member_code, u.full_name AS full_name, u.email, u.mobile,
                       u.status, sp.member_code AS sponsor_code, u.created_at
                FROM users u LEFT JOIN users sp ON sp.id = u.sponsor_id
                ${where.replace(/\bstatus\b/g, 'u.status')} ORDER BY u.created_at DESC LIMIT 5000`,
          params,
        };
      case 'commissions':
        return {
          sql: `SELECT c.id, s.invoice_reference, u.member_code AS beneficiary, c.level, c.amount_paise,
                       c.status, c.created_at
                FROM commissions c
                INNER JOIN sales s ON s.id = c.sale_id
                INNER JOIN users u ON u.id = c.beneficiary_user_id
                ${where.replace(/\bstatus\b/g, 'c.status')} ORDER BY c.created_at DESC LIMIT 5000`,
          params,
        };
      case 'withdrawals':
        return {
          sql: `SELECT w.request_reference, u.member_code, w.amount_paise, w.fee_paise, w.deduction_paise,
                       w.net_amount_paise, w.status, w.utr_reference, w.requested_at, w.paid_at
                FROM withdrawal_requests w INNER JOIN users u ON u.id = w.user_id
                ${where.replace(/\bstatus\b/g, 'w.status')} ORDER BY w.requested_at DESC LIMIT 5000`,
          params,
        };
      case 'pins':
        return {
          sql: `SELECT e.reference, e.pin_last4, p.name AS plan_name, e.status,
                       a.member_code AS assigned_to, u.member_code AS used_by, e.created_at
                FROM epins e
                INNER JOIN plans p ON p.id = e.plan_id
                LEFT JOIN users a ON a.id = e.assigned_to_user_id
                LEFT JOIN users u ON u.id = e.used_by_user_id
                ${where.replace(/\bstatus\b/g, 'e.status')} ORDER BY e.created_at DESC LIMIT 5000`,
          params,
        };
      case 'sales':
        return {
          sql: `SELECT s.invoice_reference, u.member_code AS seller, s.product_description,
                       s.gross_amount_paise, s.eligible_net_amount_paise, s.status, s.sale_date
                FROM sales s INNER JOIN users u ON u.id = s.seller_user_id
                ${where.replace(/\bstatus\b/g, 's.status')} ORDER BY s.created_at DESC LIMIT 5000`,
          params,
        };
      default:
        throw badRequest('INVALID_REPORT_TYPE', `Unknown report type: ${String(type)}`);
    }
  }

  async rows(type: ReportType, query: ReportQuery): Promise<Record<string, unknown>[]> {
    const { sql, params } = this.buildReport(type, query);
    return this.dataSource.query(sql, params);
  }

  async csv(type: ReportType, query: ReportQuery): Promise<string> {
    const rows = await this.rows(type, query);
    if (rows.length === 0) return 'no_data\n';
    const headers = Object.keys(rows[0]);
    const lines = rows.map((row) =>
      headers
        .map((header) => `"${String(row[header] ?? '').replace(/"/g, '""')}"`)
        .join(','),
    );
    return [headers.join(','), ...lines].join('\n');
  }

  async walletSummary() {
    const rows = await this.dataSource.query(
      `SELECT u.member_code, u.full_name, w.pending_balance_paise, w.available_balance_paise,
              w.held_balance_paise, w.total_credited_paise, w.total_withdrawn_paise
       FROM wallets w INNER JOIN users u ON u.id = w.user_id
       ORDER BY w.available_balance_paise DESC LIMIT 500`,
    );
    const totals = (rows as Record<string, string>[]).reduce(
      (acc, row) => {
        acc.pending += toPaise(row.pending_balance_paise);
        acc.available += toPaise(row.available_balance_paise);
        acc.held += toPaise(row.held_balance_paise);
        acc.credited += toPaise(row.total_credited_paise);
        acc.withdrawn += toPaise(row.total_withdrawn_paise);
        return acc;
      },
      { pending: 0n, available: 0n, held: 0n, credited: 0n, withdrawn: 0n },
    );
    return {
      data: rows,
      totals: {
        pendingPaise: totals.pending.toString(),
        availablePaise: totals.available.toString(),
        heldPaise: totals.held.toString(),
        totalCreditedPaise: totals.credited.toString(),
        totalWithdrawnPaise: totals.withdrawn.toString(),
      },
    };
  }
}
