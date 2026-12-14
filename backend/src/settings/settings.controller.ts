import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { SettingsService } from './settings.service';
import { AuthUser, CurrentUser, Public, Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';
import { AuditService } from '../audit/audit.service';

class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  platformName?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(90)
  settlementPeriodDays?: number;

  @IsOptional()
  @IsBoolean()
  realMoneyPayoutsEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  pinDefaultValidityDays?: number;

  @IsOptional()
  @IsEmail()
  supportEmail?: string;
}

@ApiTags('Settings')
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get('public')
  @ApiBearerAuth()
  async publicSettings() {
    const settings = await this.settings.getSystemSettings();
    return {
      platformName: settings.platformName,
      supportEmail: settings.supportEmail,
      settlementPeriodDays: settings.settlementPeriodDays,
    };
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Get()
  get() {
    return this.settings.getSystemSettings();
  }

  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @Patch()
  async update(@Body() dto: UpdateSettingsDto, @CurrentUser() user: AuthUser) {
    const updated = await this.settings.updateSystemSettings(dto);
    await this.audit.record({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SETTINGS_UPDATED',
      entityType: 'SYSTEM_SETTINGS',
      metadata: { ...dto },
    });
    return updated;
  }
}
