import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageQueryDto } from '../common/dto/pagination.dto';
import { SaleStatus } from '../common/enums';

export class CreateSaleDto {
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  invoiceReference!: string;

  @IsString()
  planVersionId!: string;

  @IsString()
  sellerUserId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(255)
  productDescription!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  grossAmountPaise!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  eligibleNetAmountPaise!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxCommissionPoolPaise?: number;

  @IsDateString()
  saleDate!: string;
}

export class VerifySaleDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}

export class RefundSaleDto {
  @IsString()
  @MinLength(5)
  @MaxLength(255)
  reason!: string;
}

export class SaleQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(SaleStatus)
  status?: SaleStatus;

  @IsOptional()
  @IsString()
  planVersionId?: string;

  @IsOptional()
  @IsString()
  sellerUserId?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;
}
