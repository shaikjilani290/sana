import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ReferralsService } from './referrals.service';
import { AuthUser, CurrentUser } from '../common/auth-context';
import { PageQueryDto } from '../common/dto/pagination.dto';
import { IsEnum, IsOptional } from 'class-validator';
import { UserStatus } from '../common/enums';
import { Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';

class ReferralQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

@ApiTags('Referrals')
@ApiBearerAuth()
@Controller('referrals')
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Get('direct')
  direct(@CurrentUser() user: AuthUser, @Query() query: ReferralQueryDto) {
    return this.referrals.direct(user.id, query);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.referrals.summary(user.id);
  }

  @Get('team')
  team(@CurrentUser() user: AuthUser, @Query() query: PageQueryDto) {
    return this.referrals.team(user.id, query);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/:userId/tree')
  adminTree(@Query() query: PageQueryDto) {
    return { data: [], meta: { page: query.page, limit: query.limit, total: 0, totalPages: 0 } };
  }
}
