import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'crypto';
import * as bcrypt from 'bcryptjs';
import { env } from '../config/env';

const PIN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  return bcrypt.compare(plain, hash);
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hmac(value: string, key: string): string {
  return createHmac('sha256', key).update(value).digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

/**
 * Member IDs look like `SIEC483920`: a fixed platform prefix plus six random
 * digits, never sequential, so IDs cannot be enumerated or inferred from an
 * account id. Collisions are astronomically unlikely (1 in a million) and are
 * retried by the caller against the unique index on `users.member_code`.
 */
export function randomMemberCode(): string {
  return `SEIC${String(randomInt(0, 1_000_000)).padStart(6, '0')}`;
}

export function randomCode(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += PIN_ALPHABET[randomInt(0, PIN_ALPHABET.length)];
  }
  return out;
}

/** Generate a cryptographically secure activation PIN, e.g. "K7QP-3M9X-T4RB-8WQ2". */
export function generateSecurePin(): { pin: string; pinHash: string } {
  const raw = randomCode(16);
  const pin = raw.match(/.{1,4}/g)!.join('-');
  return { pin, pinHash: hashPin(pin) };
}

export function normalizePin(pin: string): string {
  return pin.replace(/[\s-]/g, '').toUpperCase();
}

export function hashPin(pin: string): string {
  return hmac(normalizePin(pin), env.jwtSecret);
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function encryptionKey(): Buffer {
  const key = Buffer.from(env.bankEncryptionKey, 'hex');
  if (key.length !== 32) {
    throw new Error('BANK_ENCRYPTION_KEY must be a 64 character hex string (32 bytes)');
  }
  return key;
}

/** AES-256-GCM encryption used for bank account numbers at rest. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported encrypted payload format');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskAccountNumber(last4: string): string {
  return `••••${last4}`;
}

export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return '***';
  return `${name.slice(0, 2)}***@${domain}`;
}
