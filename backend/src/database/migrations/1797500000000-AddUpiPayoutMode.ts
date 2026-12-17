import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds `UPI` to the `payout_mode` enum on `withdrawal_requests` so UPI-based
 * payouts can be recorded distinctly from bank transfers and simulated payouts.
 */
export class AddUpiPayoutMode1797500000000 implements MigrationInterface {
  name = 'AddUpiPayoutMode1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE withdrawal_requests MODIFY COLUMN payout_mode ENUM('MANUAL_BANK_TRANSFER', 'SIMULATED', 'UPI') NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE withdrawal_requests MODIFY COLUMN payout_mode ENUM('MANUAL_BANK_TRANSFER', 'SIMULATED') NULL`,
    );
  }
}
