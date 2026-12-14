import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../common/entities';
import { PageQueryDto } from '../common/dto/pagination.dto';
import { paginate, skipTake } from '../common/pagination';

export interface AuditEntry {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AuditService {
  constructor(@InjectRepository(AuditLog) private readonly logs: Repository<AuditLog>) {}

  async record(entry: AuditEntry): Promise<void> {
    const log = this.logs.create({
      actorUserId: entry.actorUserId ?? null,
      actorRole: entry.actorRole ?? null,
      action: entry.action,
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata ?? null,
      ipAddress: entry.ip ?? null,
      userAgent: entry.userAgent ?? null,
    });
    await this.logs.save(log);
  }

  async list(query: PageQueryDto & { action?: string; entityType?: string }) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.logs.createQueryBuilder('log').orderBy('log.createdAt', 'DESC');
    if (query.action) qb.andWhere('log.action = :action', { action: query.action });
    if (query.entityType) qb.andWhere('log.entityType = :entityType', { entityType: query.entityType });
    if (query.search) {
      qb.andWhere('(log.action LIKE :s OR log.entityType LIKE :s OR log.entityId LIKE :s)', {
        s: `%${query.search}%`,
      });
    }
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    return paginate(rows, total, query.page, query.limit);
  }
}
