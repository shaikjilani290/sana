import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds a nullable `upi_id` column to `user_bank_accounts` so members can
 * receive payouts via UPI ID instead of (or alongside) a bank account.
 */
export class AddUpiIdToBankAccounts1797400000000 implements MigrationInterface {
  name = 'AddUpiIdToBankAccounts1797400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE user_bank_accounts ADD COLUMN upi_id varchar(200) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE user_bank_accounts DROP COLUMN upi_id`);
  }
}
