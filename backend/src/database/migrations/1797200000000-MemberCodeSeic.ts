import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Rewrites existing member IDs from the old sequential `MEM...` scheme to the
 * new `SEIC` + six-digit scheme (`MEM100042` → `SEIC100042`).
 *
 * - The rewrite keeps the digits, so it is injective: uniqueness of
 *   `users.member_code` is preserved and no two members can collide.
 * - Rows whose target code already exists are skipped rather than failing the
 *   migration on the unique index.
 * - Administrator codes (`ADM...`) and every other column are untouched;
 *   sponsor/referral links are stored by user id, not by code, so all
 *   relationships keep working.
 */
export class MemberCodeSeic1797200000000 implements MigrationInterface {
  name = 'MemberCodeSeic1797200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE users u
         LEFT JOIN users t ON t.member_code = CONCAT('SEIC', SUBSTRING(u.member_code, 4))
         SET u.member_code = CONCAT('SEIC', SUBSTRING(u.member_code, 4))
       WHERE u.member_code LIKE 'MEM%'
         AND CHAR_LENGTH(u.member_code) > 3
         AND t.id IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE users u
         LEFT JOIN users t ON t.member_code = CONCAT('MEM', SUBSTRING(u.member_code, 5))
         SET u.member_code = CONCAT('MEM', SUBSTRING(u.member_code, 5))
       WHERE u.member_code LIKE 'SEIC______'
         AND CHAR_LENGTH(u.member_code) = 10
         AND t.id IS NULL`,
    );
  }
}
