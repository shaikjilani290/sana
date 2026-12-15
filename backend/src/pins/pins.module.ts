import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Epin,
  EpinAssignment,
  EpinRedemption,
  Plan,
  PlanLevelCommission,
  PlanMembership,
  PlanVersion,
  Sale,
  User,
} from '../common/entities';
import { PinsService } from './pins.service';
import { PinsController } from './pins.controller';
import { MatrixModule } from '../matrix/matrix.module';
import { CommissionsModule } from '../commissions/commissions.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Epin,
      EpinAssignment,
      EpinRedemption,
      Plan,
      PlanLevelCommission,
      PlanVersion,
      PlanMembership,
      Sale,
      User,
    ]),
    MatrixModule,
    CommissionsModule,
  ],
  providers: [PinsService],
  controllers: [PinsController],
  exports: [PinsService],
})
export class PinsModule {}
