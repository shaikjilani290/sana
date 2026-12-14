import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds `epins.pin` so a SUPER_ADMIN can re-display and copy a generated E-PIN
 * after the one-time issue dialog has been closed (Show PIN -> Copy).
 *
 * Safe and idempotent:
 * - it only adds the column when it is missing and never rewrites existing
 *   rows, so every current E-PIN keeps working;
 * - rows created before this migration stay NULL, which the API reports as
 *   "full PIN not stored" (those raw values were discarded at issuance);
 * - `pin_hash` stays in place and remains the value used by redemption, so
 *   nothing about verification changes;
 * - TypeORM `synchronize` remains disabled.
 */
export class StorePinPlaintext1797100000000 implements MigrationInterface {
  name = 'StorePinPlaintext1797100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query(
      `SELECT COUNT(*) AS present
         FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'epins'
          AND COLUMN_NAME = 'pin'`,
    )) as { present: number | string }[];
    if (Number(rows[0]?.present ?? 0) > 0) return;

    await queryRunner.query('ALTER TABLE epins ADD COLUMN pin VARCHAR(32) NULL AFTER pin_last4');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Dropping the column discards every stored raw PIN; they cannot be
    // reconstructed from `pin_hash`, so this is intentionally destructive.
    await queryRunner.query('ALTER TABLE epins DROP COLUMN pin');
  }
}
