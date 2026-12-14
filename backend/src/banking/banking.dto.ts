import { IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { BankVerificationStatus } from '../common/enums';
import { PageQueryDto } from '../common/dto/pagination.dto';

export class SaveBankAccountDto {
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  accountHolderName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  bankName!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(24)
  accountNumber!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(24)
  confirmAccountNumber!: string;

  @Matches(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, { message: 'IFSC code must be 11 characters (e.g. HDFC0001234)' })
  ifscCode!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  branchName?: string;
}

export class BankQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(BankVerificationStatus)
  status?: BankVerificationStatus;
}

export class RejectBankDto {
  @IsString()
  @MinLength(5)
  @MaxLength(255)
  reason!: string;
}
