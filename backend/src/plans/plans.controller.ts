import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PlansService } from './plans.service';
import {
  CreatePlanDto,
  CreateVersionDto,
  LevelCommissionInputDto,
  PlanQueryDto,
  UpdatePlanDto,
} from './plans.dto';
import { AuthUser, CurrentUser, Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';
import { IsEnum, IsInt, IsArray, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CommissionMode } from '../common/enums';

class PreviewPlanDto {
  @Type(() => Number)
  @IsInt()
  @Min(2)
  width!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  height!: number;

  @IsEnum(CommissionMode)
  commissionMode!: CommissionMode;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  eligibleSaleAmountPaise!: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LevelCommissionInputDto)
  levels!: LevelCommissionInputDto[];
}

@ApiTags('Plans')
@ApiBearerAuth()
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  @ApiOperation({ summary: 'List plans (members only see published plans)' })
  list(@Query() query: PlanQueryDto, @CurrentUser() user: AuthUser) {
    const effective: PlanQueryDto = { ...query };
    if (user.role !== UserRole.SUPER_ADMIN) {
      effective.status = 'PUBLISHED' as never;
    }
    return this.plans.list(effective);
  }

  @Get('published-versions')
  @ApiOperation({ summary: 'Published plan versions available for enrollment' })
  publishedVersions() {
    return this.plans.publishedVersions();
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('preview')
  @ApiOperation({ summary: 'Validate a structure and preview capacity + distribution' })
  preview(@Body() dto: PreviewPlanDto) {
    return this.plans.previewStructure(dto);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post()
  create(@Body() dto: CreatePlanDto, @CurrentUser() user: AuthUser) {
    return this.plans.create(dto, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.plans.findOne(id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdatePlanDto, @CurrentUser() user: AuthUser) {
    return this.plans.update(id, dto, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post(':id/versions')
  createVersion(
    @Param('id') id: string,
    @Body() dto: CreateVersionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.plans.createVersion(id, dto, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post(':id/publish')
  publish(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.plans.publish(id, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get(':id/versions')
  versions(@Param('id') id: string) {
    return this.plans.getVersions(id);
  }
}
