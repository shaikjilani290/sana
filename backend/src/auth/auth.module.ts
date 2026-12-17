import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PasswordResetToken, RefreshToken, User, Wallet } from '../common/entities';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { env } from '../config/env';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, RefreshToken, PasswordResetToken, Wallet]),
    JwtModule.register({
      global: true,
      secret: env.jwtSecret,
    }),
  ],
  providers: [AuthService],
  controllers: [AuthController],
  exports: [AuthService],
})
export class AuthModule {}
