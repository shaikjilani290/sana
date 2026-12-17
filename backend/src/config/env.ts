import { config as loadEnv } from 'dotenv';

loadEnv();

function str(key: string, fallback = ''): string {
  const value = process.env[key];
  return value === undefined || value === '' ? fallback : value;
}

function int(key: string, fallback: number): number {
  const parsed = Number.parseInt(str(key, ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(key: string, fallback = false): boolean {
  const raw = str(key, '').toLowerCase();
  if (raw === '') return fallback;
  return raw === 'true' || raw === '1' || raw === 'yes';
}

export const env = {
  get nodeEnv(): string {
    return str('NODE_ENV', 'development');
  },
  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  },
  get isTest(): boolean {
    return this.nodeEnv === 'test';
  },
  get port(): number {
    return int('PORT', 3000);
  },
  get appName(): string {
    return str('APP_NAME', 'Sana EIC');
  },
  get corsOrigins(): string[] {
    return str('CORS_ORIGINS', 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  },
  get publicAppUrl(): string {
    return str('PUBLIC_APP_URL', 'http://localhost:5173');
  },
  get db(): {
    host: string;
    port: number;
    username: string;
    password: string;
    database: string;
    logging: boolean;
  } {
    return {
      host: str('DB_HOST', '127.0.0.1'),
      port: int('DB_PORT', 3306),
      username: str('DB_USERNAME', 'root'),
      password: str('DB_PASSWORD', ''),
      database: str('DB_DATABASE', 'sana-eic'),
      logging: bool('DB_LOGGING', false),
    };
  },
  get jwtSecret(): string {
    const secret = str('JWT_SECRET');
    if (secret.length < 32) {
      if (this.isProduction) {
        throw new Error('JWT_SECRET must be at least 32 characters in production');
      }
      return secret || 'dev_only_insecure_secret_change_me_please_1234567890';
    }
    return secret;
  },
  get jwtAccessTtl(): string {
    return str('JWT_ACCESS_TTL', '30m');
  },
  get jwtRefreshTtlDays(): number {
    return int('JWT_REFRESH_TTL_DAYS', 7);
  },
  get loginMaxAttempts(): number {
    return int('LOGIN_MAX_ATTEMPTS', 5);
  },
  get loginLockMinutes(): number {
    return int('LOGIN_LOCK_MINUTES', 15);
  },
  get bankEncryptionKey(): string {
    return str(
      'BANK_ENCRYPTION_KEY',
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    );
  },
  get realMoneyPayoutsEnabled(): boolean {
    return bool('REAL_MONEY_PAYOUTS_ENABLED', false);
  },
  get seedAdminEmail(): string {
    return str('SEED_ADMIN_EMAIL', 'admin@sana-eic.local');
  },
  get seedAdminPassword(): string {
    return str('SEED_ADMIN_PASSWORD', 'Admin@12345');
  },
  get seedMemberPassword(): string {
    return str('SEED_MEMBER_PASSWORD', 'Member@12345');
  },
  get mail(): {
    enabled: boolean;
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
    from: string;
  } {
    return {
      // SMTP is enabled automatically when a host is configured.
      enabled: str('SMTP_HOST', '') !== '',
      host: str('SMTP_HOST', ''),
      port: int('SMTP_PORT', 587),
      secure: bool('SMTP_SECURE', false),
      user: str('SMTP_USER', ''),
      password: str('SMTP_PASSWORD', ''),
      from: str('MAIL_FROM', `${this.appName} <no-reply@sana-eic.local>`),
    };
  },
  get passwordResetTtlMinutes(): number {
    return int('PASSWORD_RESET_TTL_MINUTES', 60);
  },
  get supportEmail(): string {
    return str('SUPPORT_EMAIL', 'support@sana-eic.local');
  },
};
