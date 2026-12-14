import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CommissionMode, PlanStatus } from '../common/enums';
import { PageQueryDto } from '../common/dto/pagination.dto';

export class LevelCommissionInputDto {
  @IsInt()
  @Min(1)
  @Max(20)
  @Type(() => Number)
  level!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amountPaise?: number;

  @IsOptional()
  @Matches(/^\d{1,3}(\.\d{1,4})?$/, { message: 'percentage must be a decimal with up to 4 places' })
  percentage?: string | number;
}

export class PlanStructureDto {
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(10)
  width!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  height!: number;

  @IsEnum(CommissionMode)
  commissionMode!: CommissionMode;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  eligibleSaleAmountPaise!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxCommissionPoolPaise?: number;

  @IsOptional()
  @IsBoolean()
  pinEligible?: boolean;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LevelCommissionInputDto)
  levels!: LevelCommissionInputDto[];
}

export class CreatePlanDto extends PlanStructureDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{3,40}$/, { message: 'code must be 3-40 letters, digits, dash or underscore' })
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsString()
  @MaxLength(160)
  productName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  productDescription?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  productPricePaise!: number;
}

export class UpdatePlanDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  productName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  productDescription?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productPricePaise?: number;

  @IsOptional()
  @IsEnum(PlanStatus)
  status?: PlanStatus;
}

export class CreateVersionDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(10)
  width?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  height?: number;

  @IsOptional()
  @IsEnum(CommissionMode)
  commissionMode?: CommissionMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  eligibleSaleAmountPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxCommissionPoolPaise?: number;

  @IsOptional()
  @IsBoolean()
  pinEligible?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LevelCommissionInputDto)
  levels?: LevelCommissionInputDto[];
}

export class PlanQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(PlanStatus)
  status?: PlanStatus;
}
