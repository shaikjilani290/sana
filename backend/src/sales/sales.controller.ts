import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SalesService } from './sales.service';
import { CreateSaleDto, RefundSaleDto, SaleQueryDto, VerifySaleDto } from './sales.dto';
import { AuthUser, CurrentUser, Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';

@ApiTags('Sales')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN)
@Controller('sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get()
  list(@Query() query: SaleQueryDto) {
    return this.sales.list(query);
  }

  @Post()
  create(@Body() dto: CreateSaleDto, @CurrentUser() user: AuthUser) {
    return this.sales.create(dto, user.id);
  }

  @Post(':id/verify')
  verify(@Param('id') id: string, @Body() dto: VerifySaleDto, @CurrentUser() user: AuthUser) {
    return this.sales.verify(id, dto, user.id);
  }

  @Post(':id/refund')
  refund(@Param('id') id: string, @Body() dto: RefundSaleDto, @CurrentUser() user: AuthUser) {
    return this.sales.refund(id, dto.reason, user.id);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.sales.cancel(id, user.id);
  }
}
