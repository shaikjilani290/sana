import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Makes `users.sponsor_id` nullable so a member can register without a sponsor.
 *
 * Safe and idempotent:
 * - it only relaxes the column when the live schema still declares it NOT NULL;
 * - it never rewrites, drops or truncates rows, so every existing user and
 *   existing sponsor relationship is preserved;
 * - it is a no-op on databases created from the initial schema (already NULL)
 *   and TypeORM `synchronize` remains disabled.
 */
export class MakeSponsorIdOptional1797000000000 implements MigrationInterface {
  name = 'MakeSponsorIdOptional1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query(
      `SELECT IS_NULLABLE AS isNullable
         FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'users'
          AND COLUMN_NAME = 'sponsor_id'`,
    )) as { isNullable: string }[];
    if (rows.length === 0) {
      // Nothing to relax (the column does not exist yet); the initial schema
      // creates it as NULL already.
      return;
    }
    if (String(rows[0].isNullable).toUpperCase() === 'NO') {
      await queryRunner.query('ALTER TABLE users MODIFY COLUMN sponsor_id BIGINT UNSIGNED NULL');
    }
    // The self-referencing FK (fk_users_sponsor, ON DELETE SET NULL) keeps
    // existing relationships intact and continues to index the column.
  }

  public async down(): Promise<void> {
    // Intentionally a no-op: tightening the column back to NOT NULL would fail
    // for (or destroy data of) members registered without a sponsor.
  }
}
