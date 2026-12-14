import 'reflect-metadata';
import { DataSource, DataSourceOptions } from 'typeorm';
import { ENTITIES } from '../common/entities';
import { env } from '../config/env';

export function buildDataSourceOptions(overrides: Partial<DataSourceOptions> = {}): DataSourceOptions {
  return {
    type: 'mysql',
    host: env.db.host,
    port: env.db.port,
    username: env.db.username,
    password: env.db.password,
    database: env.db.database,
    charset: 'utf8mb4_0900_ai_ci',
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: true,
    entities: ENTITIES,
    migrations: [`${__dirname}/migrations/*{.ts,.js}`],
    migrationsTableName: 'typeorm_migrations',
    synchronize: false,
    logging: env.db.logging ? ['query', 'error'] : ['error'],
    ...overrides,
  } as DataSourceOptions;
}

export const AppDataSource = new DataSource(buildDataSourceOptions());
