import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { AuthUser, CurrentUser, Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin')
  admin() {
    return this.dashboard.admin();
  }

  @Get('member')
  member(@CurrentUser() user: AuthUser) {
    return this.dashboard.member(user.id);
  }
}
