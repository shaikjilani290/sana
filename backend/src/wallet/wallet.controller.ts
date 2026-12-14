import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource, IsNull } from 'typeorm';
import { WalletService } from './wallet.service';
import { AuthUser, CurrentUser, Roles } from '../common/auth-context';
import { UserRole, WalletBucket, WalletDirection, WalletTransactionType } from '../common/enums';
import { PageQueryDto } from '../common/dto/pagination.dto';
import { AuditService } from '../audit/audit.service';
import { toPaise } from '../common/money';
import { badRequest, notFound } from '../common/api-error';
import { User } from '../common/entities';

class TransactionQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  type?: string;
}

class AdjustmentDto {
  @IsString()
  userId!: string;

  @IsInt()
  amountPaise!: number;

  @IsIn([WalletBucket.PENDING, WalletBucket.AVAILABLE])
  bucket!: WalletBucket;

  @IsString()
  @MinLength(5)
  @MaxLength(255)
  reason!: string;
}

@ApiTags('Wallet')
@ApiBearerAuth()
@Controller('wallet')
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  @Get('balance')
  balance(@CurrentUser() user: AuthUser) {
    return this.wallet.getWallet(user.id);
  }

  @Get('transactions')
  transactions(@CurrentUser() user: AuthUser, @Query() query: TransactionQueryDto) {
    return this.wallet.listTransactions(user.id, query);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/members')
  adminMembers(@Query() query: PageQueryDto) {
    return this.wallet.adminMemberBalances(query);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/adjustments')
  async adjust(@Body() dto: AdjustmentDto, @CurrentUser() actor: AuthUser) {
    const amount = toPaise(dto.amountPaise);
    if (amount === 0n) throw badRequest('INVALID_AMOUNT', 'Adjustment amount cannot be zero');

    const result = await this.dataSource.transaction(async (manager) => {
      const member = await manager.findOne(User, { where: { id: dto.userId } });
      if (!member) throw notFound('USER_NOT_FOUND', 'Member does not exist');
      const entry = await this.wallet.applyEntry(manager, {
        userId: dto.userId,
        bucket: dto.bucket,
        direction: amount > 0n ? WalletDirection.CREDIT : WalletDirection.DEBIT,
        amount: amount > 0n ? amount : -amount,
        type: WalletTransactionType.ADMIN_ADJUSTMENT,
        description: `Admin adjustment: ${dto.reason}`,
        relatedEntityType: 'ADMIN_ADJUSTMENT',
        actorUserId: actor.id,
        stats: amount > 0n ? { credited: true } : undefined,
      });
      return entry;
    });

    await this.audit.record({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'WALLET_ADJUSTMENT',
      entityType: 'WALLET',
      entityId: dto.userId,
      metadata: { amountPaise: dto.amountPaise, bucket: dto.bucket, reason: dto.reason, transactionId: result?.id },
    });

    return {
      success: true,
      transactionId: result?.id ?? null,
      wallet: await this.wallet.getWallet(dto.userId),
    };
  }
}
