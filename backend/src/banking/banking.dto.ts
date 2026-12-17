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

  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(24)
  accountNumber?: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(24)
  confirmAccountNumber?: string;

  @IsOptional()
  @Matches(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, { message: 'IFSC code must be 11 characters (e.g. HDFC0001234)' })
  ifscCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  branchName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(/^[a-zA-Z0-9.\-_]{2,200}@[a-zA-Z]{2,200}$/, {
    message: 'upiId must be a valid UPI ID (e.g. name@upi or mobilenumber@bank)',
  })
  upiId?: string;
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
