import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { PageQueryDto } from '../common/dto/pagination.dto';
import { Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';
import { IsOptional, IsString } from 'class-validator';

class AuditQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  action?: string;

  @IsOptional()
  @IsString()
  entityType?: string;
}

@ApiTags('Audit')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN)
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query() query: AuditQueryDto) {
    return this.audit.list(query);
  }
}
