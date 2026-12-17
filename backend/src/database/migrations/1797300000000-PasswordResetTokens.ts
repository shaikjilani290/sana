import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Password reset tokens for the "forgot password" flow.
 * Stores only the SHA-256 hash of the emailed token, never the raw value.
 */
export class PasswordResetTokens1797300000000 implements MigrationInterface {
  name = 'PasswordResetTokens1797300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS password_reset_tokens (
         id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
         user_id BIGINT UNSIGNED NOT NULL,
         token_hash CHAR(64) NOT NULL,
         expires_at DATETIME NOT NULL,
         used_at DATETIME NULL,
         requested_ip VARCHAR(64) NULL,
         created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
         PRIMARY KEY (id),
         UNIQUE KEY uq_password_reset_token_hash (token_hash),
         KEY idx_password_reset_user (user_id),
         CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS password_reset_tokens');
  }
}
