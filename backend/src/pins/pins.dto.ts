import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { EpinStatus } from '../common/enums';
import { PageQueryDto } from '../common/dto/pagination.dto';

export class GeneratePinsDto {
  @IsString()
  planVersionId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  quantity!: number;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsString()
  assignToUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}

export class AssignPinDto {
  @IsOptional()
  @IsString()
  epinId?: string;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsString()
  toUserId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}

export class RevokePinDto {
  @IsString()
  epinId!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(255)
  reason!: string;
}

export class RedeemPinDto {
  @IsString()
  planVersionId!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(40)
  pin!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}

export class PinQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(EpinStatus)
  status?: EpinStatus;

  @IsOptional()
  @IsString()
  planVersionId?: string;

  @IsOptional()
  @IsString()
  planId?: string;
}
