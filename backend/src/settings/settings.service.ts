import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemSetting, WithdrawalSetting } from '../common/entities';
import { env } from '../config/env';
import { ChargeType } from '../common/enums';
import { toPaise } from '../common/money';

export const SYSTEM_SETTING_KEYS = {
  SETTLEMENT_PERIOD_DAYS: 'settlement_period_days',
  REAL_MONEY_PAYOUTS_ENABLED: 'real_money_payouts_enabled',
  PLATFORM_NAME: 'platform_name',
  PIN_DEFAULT_VALIDITY_DAYS: 'pin_default_validity_days',
  SUPPORT_EMAIL: 'support_email',
} as const;

export interface SystemSettingsView {
  platformName: string;
  settlementPeriodDays: number;
  realMoneyPayoutsEnabled: boolean;
  pinDefaultValidityDays: number;
  supportEmail: string;
}

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(SystemSetting) private readonly systemSettings: Repository<SystemSetting>,
    @InjectRepository(WithdrawalSetting)
    private readonly withdrawalSettings: Repository<WithdrawalSetting>,
  ) {}

  async get<T>(key: string, fallback: T): Promise<T> {
    const row = await this.systemSettings.findOne({ where: { key } });
    if (!row) return fallback;
    return row.value as T;
  }

  async set(key: string, value: unknown, description = ''): Promise<void> {
    await this.systemSettings
      .createQueryBuilder()
      .insert()
      .into(SystemSetting)
      .values({ key, value: JSON.stringify(value), description })
      .orUpdate(['value', 'description'], ['key'])
      .execute();
  }

  async getSystemSettings(): Promise<SystemSettingsView> {
    const [platformName, settlementPeriodDays, realMoneyPayoutsEnabled, pinDefaultValidityDays, supportEmail] =
      await Promise.all([
        this.get<string>(SYSTEM_SETTING_KEYS.PLATFORM_NAME, env.appName),
        this.get<number>(SYSTEM_SETTING_KEYS.SETTLEMENT_PERIOD_DAYS, 7),
        this.get<boolean>(SYSTEM_SETTING_KEYS.REAL_MONEY_PAYOUTS_ENABLED, env.realMoneyPayoutsEnabled),
        this.get<number>(SYSTEM_SETTING_KEYS.PIN_DEFAULT_VALIDITY_DAYS, 365),
        this.get<string>(SYSTEM_SETTING_KEYS.SUPPORT_EMAIL, 'support@sana-eic.local'),
      ]);
    return {
      platformName,
      settlementPeriodDays: Number(settlementPeriodDays),
      realMoneyPayoutsEnabled: Boolean(realMoneyPayoutsEnabled),
      pinDefaultValidityDays: Number(pinDefaultValidityDays),
      supportEmail,
    };
  }

  async updateSystemSettings(input: Partial<SystemSettingsView>): Promise<SystemSettingsView> {
    if (input.platformName !== undefined) {
      await this.set(SYSTEM_SETTING_KEYS.PLATFORM_NAME, input.platformName, 'Platform display name');
    }
    if (input.settlementPeriodDays !== undefined) {
      await this.set(
        SYSTEM_SETTING_KEYS.SETTLEMENT_PERIOD_DAYS,
        input.settlementPeriodDays,
        'Days before pending commission becomes withdrawable',
      );
    }
    if (input.realMoneyPayoutsEnabled !== undefined) {
      await this.set(
        SYSTEM_SETTING_KEYS.REAL_MONEY_PAYOUTS_ENABLED,
        input.realMoneyPayoutsEnabled,
        'Feature flag for real money payouts',
      );
    }
    if (input.pinDefaultValidityDays !== undefined) {
      await this.set(
        SYSTEM_SETTING_KEYS.PIN_DEFAULT_VALIDITY_DAYS,
        input.pinDefaultValidityDays,
        'Default PIN validity in days',
      );
    }
    if (input.supportEmail !== undefined) {
      await this.set(SYSTEM_SETTING_KEYS.SUPPORT_EMAIL, input.supportEmail, 'Support email');
    }
    return this.getSystemSettings();
  }

  async settlementPeriodDays(): Promise<number> {
    const value = await this.get<number>(SYSTEM_SETTING_KEYS.SETTLEMENT_PERIOD_DAYS, 7);
    const days = Number(value);
    return Number.isFinite(days) && days >= 0 ? days : 7;
  }

  async saveWithdrawalSettings(row: WithdrawalSetting): Promise<WithdrawalSetting> {
    return this.withdrawalSettings.save(row);
  }

  /** Creates the settings row on first access so the platform always has a policy. */
  async ensureWithdrawalSettings(): Promise<WithdrawalSetting> {
    let row = await this.withdrawalSettings.findOne({ where: { id: 1 } });
    if (!row) {
      row = this.withdrawalSettings.create({
        id: 1,
        withdrawalsEnabled: false,
        minAmountPaise: toPaise(50000).toString(),
        maxAmountPaise: toPaise(5000000).toString(),
        dailyLimitPaise: toPaise(5000000).toString(),
        feeType: ChargeType.FIXED,
        feeValue: '0',
        deductionType: ChargeType.FIXED,
        deductionValue: '0',
        allowedDays: '1,2,3,4,5,6,7',
        requireVerifiedBank: true,
        processingInstructions: 'Payouts are processed manually by the finance team within 3 working days.',
      });
      await this.withdrawalSettings.save(row);
    }
    return row;
  }
}
