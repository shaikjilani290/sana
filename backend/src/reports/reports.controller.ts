import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { ReportsService, ReportType } from './reports.service';
import { Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';
import { badRequest } from '../common/api-error';

class ReportQueryDto {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  status?: string;
}

class ExportQueryDto extends ReportQueryDto {
  @IsIn(['members', 'commissions', 'withdrawals', 'pins', 'sales'])
  type!: ReportType;

  @IsOptional()
  @IsIn(['json', 'csv'])
  format?: 'json' | 'csv';
}

@ApiTags('Reports')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('overview')
  overview() {
    return this.reports.overview();
  }

  @Get('wallets')
  wallets() {
    return this.reports.walletSummary();
  }

  @Get('export')
  async export(@Query() query: ExportQueryDto, @Res() res: Response) {
    const { type } = query;
    if (!['members', 'commissions', 'withdrawals', 'pins', 'sales'].includes(type)) {
      throw badRequest('INVALID_REPORT_TYPE', 'Unsupported report type');
    }
    if (query.format === 'csv') {
      const csv = await this.reports.csv(type, query);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${type}-report.csv"`);
      res.send(csv);
      return;
    }
    const rows = await this.reports.rows(type, query);
    res.json({ data: rows });
  }

  @Get(':type')
  async byType(@Param('type') type: ReportType, @Query() query: ReportQueryDto) {
    if (!['members', 'commissions', 'withdrawals', 'pins', 'sales'].includes(type)) {
      throw badRequest('INVALID_REPORT_TYPE', 'Unsupported report type');
    }
    return { data: await this.reports.rows(type, query) };
  }
}
