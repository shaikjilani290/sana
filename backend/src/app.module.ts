import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { buildDataSourceOptions } from './database/data-source';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { JwtAuthGuard, RolesGuard } from './common/auth-context';
import { User } from './common/entities';
import { AuthModule } from './auth/auth.module';
import { MailModule } from './mail/mail.module';
import { UsersModule } from './users/users.module';
import { SettingsModule } from './settings/settings.module';
import { AuditModule } from './audit/audit.module';
import { PlansModule } from './plans/plans.module';
import { MatrixModule } from './matrix/matrix.module';
import { PinsModule } from './pins/pins.module';
import { ReferralsModule } from './referrals/referrals.module';
import { SalesModule } from './sales/sales.module';
import { CommissionsModule } from './commissions/commissions.module';
import { WalletModule } from './wallet/wallet.module';
import { WithdrawalsModule } from './withdrawals/withdrawals.module';
import { BankingModule } from './banking/banking.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { ReportsModule } from './reports/reports.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot(buildDataSourceOptions()),
    TypeOrmModule.forFeature([User]),
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60000, limit: 300 }]),
    SettingsModule,
    AuditModule,
    MailModule,
    AuthModule,
    UsersModule,
    PlansModule,
    MatrixModule,
    PinsModule,
    ReferralsModule,
    SalesModule,
    CommissionsModule,
    WalletModule,
    WithdrawalsModule,
    BankingModule,
    DashboardModule,
    ReportsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
