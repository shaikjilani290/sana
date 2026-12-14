import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  MatrixNode,
  Plan,
  PlanMembership,
  PlanVersion,
  RefreshToken,
  User,
  UserBankAccount,
  Wallet,
} from '../common/entities';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Wallet,
      PlanMembership,
      PlanVersion,
      Plan,
      MatrixNode,
      UserBankAccount,
      RefreshToken,
    ]),
  ],
  providers: [UsersService],
  controllers: [UsersController],
  exports: [UsersService],
})
export class UsersModule {}
