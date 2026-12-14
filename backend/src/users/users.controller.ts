import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { MemberQueryDto, UpdateMemberStatusDto, UpdateProfileDto } from './users.dto';
import { AuthUser, CurrentUser, Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';

@ApiTags('Members')
@ApiBearerAuth()
@Controller('members')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me/profile')
  profile(@CurrentUser() user: AuthUser) {
    return this.users.profile(user.id);
  }

  @Patch('me/profile')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(user.id, dto);
  }

  @Get('me/plans')
  myPlans(@CurrentUser() user: AuthUser) {
    return this.users.myPlans(user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get()
  list(@Query() query: MemberQueryDto) {
    return this.users.list(query);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get(':id')
  detail(@Param('id') id: string) {
    return this.users.detail(id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Patch(':id/status')
  updateStatus(@Param('id') id: string, @Body() dto: UpdateMemberStatusDto, @CurrentUser() user: AuthUser) {
    return this.users.updateStatus(id, dto, user.id);
  }
}
