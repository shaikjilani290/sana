import { IsEmail, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PageQueryDto } from '../common/dto/pagination.dto';
import { UserStatus } from '../common/enums';

export class MemberQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsString()
  planId?: string;

  @IsOptional()
  @IsString()
  sponsorId?: string;
}

export class UpdateMemberStatusDto {
  @IsEnum(UserStatus)
  status!: UserStatus;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  fullName?: string;

  @IsOptional()
  @Matches(/^[0-9+]{7,20}$/, { message: 'mobile must be 7-20 digits and may start with +' })
  mobile?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(190)
  email?: string;
}
