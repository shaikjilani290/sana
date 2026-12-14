import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  MatrixNode,
  MatrixPlacementLog,
  MatrixRoot,
  PlanMembership,
  PlanVersion,
  User,
} from '../common/entities';
import { MatrixService } from './matrix.service';
import { MatrixController } from './matrix.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([PlanVersion, MatrixNode, MatrixRoot, MatrixPlacementLog, PlanMembership, User]),
  ],
  providers: [MatrixService],
  controllers: [MatrixController],
  exports: [MatrixService],
})
export class MatrixModule {}
