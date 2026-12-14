import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
const PASSWORD_MESSAGE = 'password must be 8-72 characters and contain at least one letter and one number';

export class RegisterDto {
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  fullName!: string;

  @Matches(/^[0-9+]{7,20}$/, { message: 'mobile must be 7-20 digits and may start with +' })
  mobile!: string;

  @IsEmail()
  @MaxLength(190)
  email!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password!: string;

  @IsString()
  confirmPassword!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(20)
  sponsorCode!: string;
}

export class LoginDto {
  @IsString()
  @MaxLength(190)
  identifier!: string;

  @IsString()
  @MaxLength(72)
  password!: string;
}

export class RefreshDto {
  @IsString()
  refreshToken!: string;
}

export class LogoutDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class ChangePasswordDto {
  @IsString()
  currentPassword!: string;

  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  newPassword!: string;

  @IsString()
  confirmPassword!: string;
}
