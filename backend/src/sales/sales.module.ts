import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Plan, PlanMembership, PlanVersion, Sale, User } from '../common/entities';
import { SalesService } from './sales.service';
import { SalesController } from './sales.controller';
import { CommissionsModule } from '../commissions/commissions.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Sale, PlanVersion, Plan, User, PlanMembership]),
    CommissionsModule,
  ],
  providers: [SalesService],
  controllers: [SalesController],
  exports: [SalesService],
})
export class SalesModule {}
