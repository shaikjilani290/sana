import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Commission,
  Epin,
  EpinRedemption,
  MatrixNode,
  Plan,
  PlanMembership,
  PlanVersion,
  Sale,
  User,
  Wallet,
  WalletTransaction,
  WithdrawalRequest,
} from '../common/entities';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Wallet,
      Plan,
      PlanVersion,
      PlanMembership,
      MatrixNode,
      Epin,
      Sale,
      Commission,
      WithdrawalRequest,
      WalletTransaction,
      EpinRedemption,
    ]),
  ],
  providers: [DashboardService],
  controllers: [DashboardController],
})
export class DashboardModule {}
