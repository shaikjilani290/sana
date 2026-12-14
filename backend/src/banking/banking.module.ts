import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User, UserBankAccount } from '../common/entities';
import { BankingService } from './banking.service';
import { BankingController } from './banking.controller';

@Module({
  imports: [TypeOrmModule.forFeature([UserBankAccount, User])],
  providers: [BankingService],
  controllers: [BankingController],
  exports: [BankingService],
})
export class BankingModule {}
