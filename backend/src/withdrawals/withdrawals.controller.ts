import { Body, Controller, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { WithdrawalsService } from './withdrawals.service';
import {
  CreateWithdrawalDto,
  MarkPaidDto,
  ProcessWithdrawalDto,
  RejectWithdrawalDto,
  UpdateWithdrawalSettingsDto,
  WithdrawalQueryDto,
} from './withdrawals.dto';
import { AuthUser, CurrentUser, ReqMeta, Roles } from '../common/auth-context';
import type { RequestMeta } from '../common/auth-context';
import { UserRole } from '../common/enums';
import { toPaise } from '../common/money';

@ApiTags('Withdrawals')
@ApiBearerAuth()
@Controller('withdrawals')
export class WithdrawalsController {
  constructor(private readonly withdrawals: WithdrawalsService) {}

  @Get('settings')
  settings() {
    return this.withdrawals.getSettings();
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Patch('settings')
  updateSettings(@Body() dto: UpdateWithdrawalSettingsDto, @CurrentUser() user: AuthUser) {
    return this.withdrawals.updateSettings(dto, user.id);
  }

  @Get('preview')
  async preview(@Query('amountPaise') amountPaise: string) {
    return this.withdrawals.computeBreakdown(amountPaise ? toPaise(amountPaise).toString() : '0');
  }

  @Get('my-requests')
  myRequests(@CurrentUser() user: AuthUser, @Query() query: WithdrawalQueryDto) {
    return this.withdrawals.myRequests(user.id, query);
  }

  @Get('my-summary')
  mySummary(@CurrentUser() user: AuthUser) {
    return this.withdrawals.mySummary(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateWithdrawalDto, @ReqMeta() meta: RequestMeta) {
    return this.withdrawals.request(user.id, dto, meta);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.withdrawals.cancel(id, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin')
  adminList(@Query() query: WithdrawalQueryDto) {
    return this.withdrawals.adminList(query);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/stats')
  stats() {
    return this.withdrawals.stats();
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/export')
  async export(@Query() query: WithdrawalQueryDto, @Res() res: Response) {
    const result = await this.withdrawals.adminList({ ...query, page: 1, limit: 100 });
    const header = [
      'reference',
      'member_code',
      'member_name',
      'amount_paise',
      'fee_paise',
      'deduction_paise',
      'net_paise',
      'status',
      'utr',
      'requested_at',
      'paid_at',
    ].join(',');
    const lines = result.data.map((row) =>
      [
        row.requestReference,
        row.memberCode ?? '',
        row.memberName ?? '',
        row.amountPaise,
        row.feePaise,
        row.deductionPaise,
        row.netAmountPaise,
        row.status,
        row.utrReference ?? '',
        new Date(row.requestedAt).toISOString(),
        row.paidAt ? new Date(row.paidAt).toISOString() : '',
      ]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(','),
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="withdrawals.csv"');
    res.send([header, ...lines].join('\n'));
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get(':id')
  detail(@Param('id') id: string) {
    return this.withdrawals.detail(id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post(':id/approve')
  approve(@Param('id') id: string, @Body() dto: ProcessWithdrawalDto, @CurrentUser() user: AuthUser) {
    return this.withdrawals.approve(id, user.id, dto.note);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post(':id/process')
  process(@Param('id') id: string, @Body() dto: ProcessWithdrawalDto, @CurrentUser() user: AuthUser) {
    return this.withdrawals.process(id, user.id, dto.note);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post(':id/reject')
  reject(@Param('id') id: string, @Body() dto: RejectWithdrawalDto, @CurrentUser() user: AuthUser) {
    return this.withdrawals.reject(id, dto.reason, user.id);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post(':id/mark-paid')
  markPaid(@Param('id') id: string, @Body() dto: MarkPaidDto, @CurrentUser() user: AuthUser) {
    return this.withdrawals.markPaid(id, dto, user.id);
  }
}
