import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CommissionsService } from './commissions.service';
import { AuthUser, CurrentUser, Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';
import { IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../common/dto/pagination.dto';

class CommissionQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  level?: string;

  @IsOptional()
  @IsString()
  planVersionId?: string;

  @IsOptional()
  @IsString()
  saleId?: string;

  @IsOptional()
  @IsString()
  beneficiaryUserId?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;
}

@ApiTags('Commissions')
@ApiBearerAuth()
@Controller('commissions')
export class CommissionsController {
  constructor(private readonly commissions: CommissionsService) {}

  @Get('my-income')
  myIncome(@CurrentUser() user: AuthUser, @Query() query: CommissionQueryDto) {
    return this.commissions.myIncome(user.id, query);
  }

  @Get('my-summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.commissions.summary(user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('summary/:userId')
  memberSummary(@Query('userId') userId: string) {
    return this.commissions.summary(userId);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('settle')
  @HttpCode(200)
  settle(@CurrentUser() user: AuthUser) {
    return this.commissions.settle(user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get()
  list(@Query() query: CommissionQueryDto) {
    return this.commissions.list(query);
  }
}
