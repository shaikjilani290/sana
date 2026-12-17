import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ChargeType, WithdrawalStatus } from '../common/enums';
import { PageQueryDto } from '../common/dto/pagination.dto';

export class CreateWithdrawalDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountPaise!: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(/^[a-zA-Z0-9.\-_]{2,200}@[a-zA-Z]{2,200}$/, {
    message: 'upiId must be a valid UPI ID (e.g. name@upi or mobilenumber@bank)',
  })
  upiId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}

export class RejectWithdrawalDto {
  @IsString()
  @MinLength(5)
  @MaxLength(255)
  reason!: string;
}

export class ProcessWithdrawalDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}

export class MarkPaidDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  utrReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}

export class UpdateWithdrawalSettingsDto {
  @IsOptional()
  @IsBoolean()
  withdrawalsEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minAmountPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxAmountPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  dailyLimitPaise?: number;

  @IsOptional()
  @IsEnum(ChargeType)
  feeType?: ChargeType;

  @IsOptional()
  @Matches(/^\d{1,10}(\.\d{1,4})?$/, { message: 'feeValue must be a decimal with up to 4 places' })
  feeValue?: string | number;

  @IsOptional()
  @IsEnum(ChargeType)
  deductionType?: ChargeType;

  @IsOptional()
  @Matches(/^\d{1,10}(\.\d{1,4})?$/, { message: 'deductionValue must be a decimal with up to 4 places' })
  deductionValue?: string | number;

  @IsOptional()
  @Matches(/^(\d,)*\d$/, { message: 'allowedDays must be a comma separated list such as 1,2,3,4,5' })
  allowedDays?: string;

  @IsOptional()
  @IsBoolean()
  requireVerifiedBank?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  processingInstructions?: string;
}

export class WithdrawalQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(WithdrawalStatus)
  status?: WithdrawalStatus;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;
}
