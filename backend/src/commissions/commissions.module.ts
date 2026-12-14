import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Commission, Plan, PlanVersion, Sale, User } from '../common/entities';
import { CommissionsService } from './commissions.service';
import { CommissionsController } from './commissions.controller';
import { CommissionEngineService } from './commission-engine.service';

@Module({
  imports: [TypeOrmModule.forFeature([Commission, Sale, User, PlanVersion, Plan])],
  providers: [CommissionsService, CommissionEngineService],
  controllers: [CommissionsController],
  exports: [CommissionEngineService, CommissionsService],
})
export class CommissionsModule {}
