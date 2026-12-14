process.env.NODE_ENV = 'test';
process.env.DB_HOST = process.env.TEST_DB_HOST ?? '127.0.0.1';
process.env.DB_PORT = process.env.TEST_DB_PORT ?? '3307';
process.env.DB_USERNAME = process.env.TEST_DB_USERNAME ?? 'sana-eic-app';
process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD ?? 'SanaEICApp2026Devx1';
process.env.DB_DATABASE = process.env.TEST_DB_DATABASE ?? 'sana-eic-test';
process.env.JWT_SECRET = process.env.TEST_JWT_SECRET ?? 'test_secret_for_sana-eic_e2e_suite_0123456789';
process.env.BANK_ENCRYPTION_KEY =
  process.env.TEST_BANK_ENCRYPTION_KEY ??
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.REAL_MONEY_PAYOUTS_ENABLED = 'false';
