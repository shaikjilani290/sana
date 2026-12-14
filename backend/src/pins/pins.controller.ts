import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { PinsService } from './pins.service';
import { AssignPinDto, GeneratePinsDto, PinQueryDto, RedeemPinDto, RevokePinDto } from './pins.dto';
import { AuthUser, CurrentUser, ReqMeta, Roles } from '../common/auth-context';
import type { RequestMeta } from '../common/auth-context';
import { UserRole } from '../common/enums';

@ApiTags('E-PINs')
@ApiBearerAuth()
@Controller('pins')
export class PinsController {
  constructor(private readonly pins: PinsService) {}

  @Get('my-pins')
  myPins(@CurrentUser() user: AuthUser) {
    return this.pins.myPins(user.id);
  }

  @HttpCode(200)
  @Post('redeem')
  redeem(@CurrentUser() user: AuthUser, @Body() dto: RedeemPinDto, @ReqMeta() meta: RequestMeta) {
    return this.pins.redeem(user.id, dto, meta);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get()
  list(@Query() query: PinQueryDto) {
    return this.pins.list(query);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('history')
  history(@Query() query: PinQueryDto) {
    return this.pins.history(query);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('assignment-history')
  assignmentHistory(@Query() query: PinQueryDto) {
    return this.pins.assignmentHistory(query);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('counts')
  counts() {
    return this.pins.counts();
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('export')
  @Header('Content-Type', 'text/csv')
  async export(@Query() query: PinQueryDto, @Res() res: Response) {
    const csv = await this.pins.exportCsv(query);
    res.setHeader('Content-Disposition', 'attachment; filename="epin-report.csv"');
    res.send(csv);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get(':id/reveal')
  reveal(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.pins.reveal(id, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('generate')
  generate(@Body() dto: GeneratePinsDto, @CurrentUser() user: AuthUser) {
    return this.pins.generate(dto, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('assign')
  assign(@Body() dto: AssignPinDto, @CurrentUser() user: AuthUser) {
    return this.pins.assign(dto, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('revoke')
  revoke(@Body() dto: RevokePinDto, @CurrentUser() user: AuthUser) {
    return this.pins.revoke(dto, user.id);
  }
}
