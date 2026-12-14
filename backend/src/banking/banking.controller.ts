import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BankingService } from './banking.service';
import { BankQueryDto, RejectBankDto, SaveBankAccountDto } from './banking.dto';
import { AuthUser, CurrentUser, Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';

@ApiTags('Banking')
@ApiBearerAuth()
@Controller('banking')
export class BankingController {
  constructor(private readonly banking: BankingService) {}

  @Get('me')
  mine(@CurrentUser() user: AuthUser) {
    return this.banking.mine(user.id);
  }

  @Put('me')
  save(@CurrentUser() user: AuthUser, @Body() dto: SaveBankAccountDto) {
    return this.banking.save(user.id, dto);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin')
  list(@Query() query: BankQueryDto) {
    return this.banking.list(query);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/:id/verify')
  verify(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.banking.verify(id, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/:id/reject')
  reject(@Param('id') id: string, @Body() dto: RejectBankDto, @CurrentUser() user: AuthUser) {
    return this.banking.reject(id, dto.reason, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/:id/reveal')
  reveal(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.banking.reveal(id, user.id);
  }
}
