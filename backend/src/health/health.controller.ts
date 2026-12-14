import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Public } from '../common/auth-context';

@ApiTags('Health')
@Controller()
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Public()
  @Get('health')
  health() {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  async ready() {
    try {
      await this.dataSource.query('SELECT 1');
      const tables = await this.dataSource.query(
        `SELECT COUNT(*) AS count FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name IN ('users','plans','matrix_nodes','wallets')`,
      );
      const count = Number((tables as { count: string }[])[0]?.count ?? 0);
      return {
        status: count === 4 ? 'ready' : 'degraded',
        database: 'connected',
        coreTables: count,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      return {
        status: 'not_ready',
        database: 'unavailable',
        message: error instanceof Error ? error.message : 'unknown error',
        timestamp: new Date().toISOString(),
      };
    }
  }
}
