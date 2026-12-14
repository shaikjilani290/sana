import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  User,
  UserBankAccount,
  WithdrawalRequest,
  WithdrawalStatusHistory,
} from '../common/entities';
import { WithdrawalsService } from './withdrawals.service';
import { WithdrawalsController } from './withdrawals.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([WithdrawalRequest, WithdrawalStatusHistory, UserBankAccount, User]),
  ],
  providers: [WithdrawalsService],
  controllers: [WithdrawalsController],
  exports: [WithdrawalsService],
})
export class WithdrawalsModule {}
