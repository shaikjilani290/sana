import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Plan, PlanLevelCommission, PlanMembership, PlanVersion } from '../common/entities';
import { PlansService } from './plans.service';
import { PlansController } from './plans.controller';
import { MatrixModule } from '../matrix/matrix.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Plan, PlanVersion, PlanLevelCommission, PlanMembership]),
    MatrixModule,
  ],
  providers: [PlansService],
  controllers: [PlansController],
  exports: [PlansService],
})
export class PlansModule {}
