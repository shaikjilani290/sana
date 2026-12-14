import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Epin,
  EpinAssignment,
  EpinRedemption,
  Plan,
  PlanMembership,
  PlanVersion,
  User,
} from '../common/entities';
import { PinsService } from './pins.service';
import { PinsController } from './pins.controller';
import { MatrixModule } from '../matrix/matrix.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Epin, EpinAssignment, EpinRedemption, Plan, PlanVersion, PlanMembership, User]),
    MatrixModule,
  ],
  providers: [PinsService],
  controllers: [PinsController],
  exports: [PinsService],
})
export class PinsModule {}
