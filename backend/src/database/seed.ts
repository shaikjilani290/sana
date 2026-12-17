import 'reflect-metadata';
import { JwtService } from '@nestjs/jwt';
import { AppDataSource } from './data-source';
import { env } from '../config/env';
import {
  AuditLog,
  Epin,
  EpinAssignment,
  EpinRedemption,
  Plan,
  PlanLevelCommission,
  PlanMembership,
  PlanVersion,
  PasswordResetToken,
  RefreshToken,
  Sale,
  SystemSetting,
  User,
  UserBankAccount,
  Wallet,
  WalletTransaction,
  WithdrawalRequest,
  WithdrawalSetting,
  WithdrawalStatusHistory,
  MatrixNode,
  MatrixRoot,
} from '../common/entities';
import { CommissionMode, UserRole, UserStatus } from '../common/enums';
import { hashPassword, encryptSecret } from '../common/crypto';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';
import { MatrixService } from '../matrix/matrix.service';
import { PlansService } from '../plans/plans.service';
import { PinsService } from '../pins/pins.service';
import { SalesService } from '../sales/sales.service';
import { WithdrawalsService, MIN_DIRECT_REFERRALS } from '../withdrawals/withdrawals.service';
import { CommissionEngineService } from '../commissions/commission-engine.service';
import { AuthService } from '../auth/auth.service';
import { MailService } from '../mail/mail.service';

const DEMO_NAMES = [
  'Aarav Sharma',
  'Diya Patel',
  'Vivaan Reddy',
  'Ananya Nair',
  'Ishaan Gupta',
  'Meera Iyer',
  'Kabir Singh',
  'Saanvi Desai',
  'Arjun Menon',
  'Riya Kulkarni',
  'Aditya Rao',
  'Neha Joshi',
  'Rohan Verma',
  'Priya Pillai',
  'Karan Malhotra',
  'Sneha Bhatt',
  'Vikram Chauhan',
  'Tanvi Shetty',
  'Rahul Kapoor',
  'Pooja Agarwal',
];

function assertSafeToSeed(): void {
  if (env.isProduction) {
    throw new Error('Refusing to run the development seeder with NODE_ENV=production');
  }
  const dbName = env.db.database.toLowerCase();
  if (dbName.includes('prod')) {
    throw new Error(`Refusing to seed database "${dbName}": the name looks like a production database`);
  }
}

async function main(): Promise<void> {
  assertSafeToSeed();
  await AppDataSource.initialize();
  const ds = AppDataSource;

  const audit = new AuditService(ds.getRepository(AuditLog));
  const settings = new SettingsService(
    ds.getRepository(SystemSetting),
    ds.getRepository(WithdrawalSetting),
  );
  const wallet = new WalletService(ds.getRepository(Wallet), ds.getRepository(WalletTransaction));
  const matrix = new MatrixService(
    ds.getRepository(PlanVersion),
    ds.getRepository(MatrixNode),
    ds.getRepository(MatrixRoot),
    ds.getRepository(PlanMembership),
    ds.getRepository(User),
  );
  const plans = new PlansService(
    ds.getRepository(Plan),
    ds.getRepository(PlanVersion),
    ds.getRepository(PlanLevelCommission),
    ds.getRepository(PlanMembership),
    ds,
    audit,
    matrix,
  );
  const engine = new CommissionEngineService(wallet);
  const pins = new PinsService(
    ds.getRepository(Epin),
    ds.getRepository(EpinAssignment),
    ds.getRepository(EpinRedemption),
    ds.getRepository(PlanVersion),
    ds.getRepository(Plan),
    ds.getRepository(PlanMembership),
    ds.getRepository(User),
    ds,
    audit,
    matrix,
    settings,
    wallet,
    engine,
  );
  const sales = new SalesService(
    ds.getRepository(Sale),
    ds.getRepository(PlanVersion),
    ds.getRepository(Plan),
    ds.getRepository(User),
    ds.getRepository(PlanMembership),
    ds,
    audit,
    engine,
  );
  const withdrawals = new WithdrawalsService(
    ds.getRepository(WithdrawalRequest),
    ds.getRepository(WithdrawalStatusHistory),
    ds.getRepository(UserBankAccount),
    ds.getRepository(User),
    settings,
    wallet,
    ds,
    audit,
  );
  const auth = new AuthService(
    ds.getRepository(User),
    ds.getRepository(RefreshToken),
    ds.getRepository(PasswordResetToken),
    ds.getRepository(Wallet),
    new JwtService({ secret: env.jwtSecret }),
    ds,
    audit,
    new MailService(),
  );

  const existingAdmin = await ds.getRepository(User).findOne({ where: { role: UserRole.SUPER_ADMIN } });
  if (existingAdmin) {
    console.log('Seed data already present (super admin exists). Nothing to do.');
    console.log(`Admin login: ${existingAdmin.email}`);
    await ds.destroy();
    return;
  }

  console.log('Seeding development data...');

  // --- Platform settings -----------------------------------------------------
  await settings.updateSystemSettings({
    platformName: 'Sana EIC',
    realMoneyPayoutsEnabled: false,
    pinDefaultValidityDays: 365,
    supportEmail: 'support@sana-eic.local',
  });
  const withdrawalSettings = await settings.ensureWithdrawalSettings();
  Object.assign(withdrawalSettings, {
    withdrawalsEnabled: true,
    minAmountPaise: '10000',
    maxAmountPaise: '5000000',
    dailyLimitPaise: '5000000',
    feeType: 'FIXED',
    feeValue: '1000',
    deductionType: 'FIXED',
    deductionValue: '0',
    allowedDays: '1,2,3,4,5,6,7',
    requireVerifiedBank: true,
    processingInstructions:
      'Development fixture: payouts are simulated. Real transfers require the real-money feature flag.',
  });
  await settings.saveWithdrawalSettings(withdrawalSettings);

  // --- Super admin -----------------------------------------------------------
  const admin = ds.getRepository(User).create({
    memberCode: 'ADM100001',
    fullName: 'Platform Administrator',
    email: env.seedAdminEmail.toLowerCase(),
    mobile: '9000000001',
    passwordHash: await hashPassword(env.seedAdminPassword),
    role: UserRole.SUPER_ADMIN,
    status: UserStatus.ACTIVE,
    sponsorId: null,
    referralCode: 'ADMIN001',
    isSeedData: true,
    activatedAt: new Date(),
  });
  await ds.getRepository(User).save(admin);
  await ds.getRepository(Wallet).save(ds.getRepository(Wallet).create({ userId: admin.id }));
  console.log(`Admin created: ${admin.email} / ${env.seedAdminPassword}`);

  // --- Members ---------------------------------------------------------------
  const members: User[] = [];
  const firstMember = ds.getRepository(User).create({
    memberCode: 'SIEC481520',
    fullName: DEMO_NAMES[0],
    email: 'demo1@sana-eic.local',
    mobile: '9000000101',
    passwordHash: await hashPassword(env.seedMemberPassword),
    role: UserRole.MEMBER,
    status: UserStatus.INACTIVE,
    sponsorId: null,
    referralCode: 'DEMO0001',
    isSeedData: true,
  });
  await ds.getRepository(User).save(firstMember);
  await ds.getRepository(Wallet).save(ds.getRepository(Wallet).create({ userId: firstMember.id }));
  members.push(firstMember);

  for (let i = 1; i < DEMO_NAMES.length; i++) {
    const sponsor = members[i - 1];
    const result = await auth.register(
      {
        fullName: DEMO_NAMES[i],
        mobile: `90000001${String(i + 1).padStart(2, '0')}`,
        email: `demo${i + 1}@sana-eic.local`,
        password: env.seedMemberPassword,
        confirmPassword: env.seedMemberPassword,
        sponsorCode: sponsor.memberCode,
      },
      { ip: '127.0.0.1', userAgent: 'seed-script' },
    );
    const created = await ds.getRepository(User).findOne({ where: { id: result.user.id } });
    if (created) {
      created.isSeedData = true;
      await ds.getRepository(User).save(created);
      members.push(created);
    }
  }
  console.log(`${members.length} demo members created (password: ${env.seedMemberPassword})`);

  // --- Plans -----------------------------------------------------------------
  const starterPlan = await plans.create(
    {
      name: 'Demo Starter Plan',
      code: 'DEMO-STARTER',
      description: 'Development fixture: 3 x 4 fixed-income matrix plan.',
      productName: 'Starter Digital Toolkit',
      productDescription: 'Synthetic product used only for development fixtures.',
      productPricePaise: 100000,
      width: 3,
      height: 4,
      commissionMode: CommissionMode.FIXED,
      eligibleSaleAmountPaise: 100000,
      maxCommissionPoolPaise: 100000,
      pinEligible: true,
      levels: [
        { level: 1, amountPaise: 10000 },
        { level: 2, amountPaise: 5000 },
        { level: 3, amountPaise: 2500 },
        { level: 4, amountPaise: 1000 },
      ],
    },
    admin.id,
  );
  await plans.publish(starterPlan.id, admin.id);

  const premiumPlan = await plans.create(
    {
      name: 'Demo Premium Plan',
      code: 'DEMO-PREMIUM',
      description: 'Development fixture: 5 x 5 percentage-income matrix plan.',
      productName: 'Premium Business Suite',
      productDescription: 'Synthetic product used only for development fixtures.',
      productPricePaise: 200000,
      width: 5,
      height: 5,
      commissionMode: CommissionMode.PERCENTAGE,
      eligibleSaleAmountPaise: 200000,
      maxCommissionPoolPaise: 200000,
      pinEligible: true,
      levels: [
        { level: 1, percentage: '5.0000' },
        { level: 2, percentage: '3.0000' },
        { level: 3, percentage: '2.0000' },
        { level: 4, percentage: '1.0000' },
        { level: 5, percentage: '0.5000' },
      ],
    },
    admin.id,
  );
  await plans.publish(premiumPlan.id, admin.id);

  const starterDetail = await plans.findOne(starterPlan.id);
  const premiumDetail = await plans.findOne(premiumPlan.id);
  const starterVersion = starterDetail.versions.find((v) => v.status === 'PUBLISHED')!;
  const premiumVersion = premiumDetail.versions.find((v) => v.status === 'PUBLISHED')!;
  console.log(`Plans published: ${starterDetail.name} (v${starterVersion.version}), ${premiumDetail.name} (v${premiumVersion.version})`);

  // --- PINs ------------------------------------------------------------------
  const starterBatch = await pins.generate(
    { planVersionId: starterVersion.id, quantity: 30 },
    admin.id,
  );
  const premiumBatch = await pins.generate(
    { planVersionId: premiumVersion.id, quantity: 20 },
    admin.id,
  );
  console.log(`PINs generated: ${starterBatch.count} starter, ${premiumBatch.count} premium`);

  // --- Activation ------------------------------------------------------------
  const starterMembers = members.slice(0, 14);
  const premiumMembers = members.slice(14, 20);

  for (let i = 0; i < starterMembers.length; i++) {
    const member = starterMembers[i];
    const pin = starterBatch.pins[i];
    await pins.redeem(member.id, { planVersionId: starterVersion.id, pin: pin.pin }, { ip: '127.0.0.1', userAgent: 'seed-script' });
  }
  for (let i = 0; i < premiumMembers.length; i++) {
    const member = premiumMembers[i];
    const pin = premiumBatch.pins[i];
    await pins.redeem(member.id, { planVersionId: premiumVersion.id, pin: pin.pin }, { ip: '127.0.0.1', userAgent: 'seed-script' });
  }
  console.log(`Activated ${starterMembers.length} members in starter plan and ${premiumMembers.length} in premium plan`);

  // --- Bank accounts ---------------------------------------------------------
  const bankHolders = members;
  for (let i = 0; i < bankHolders.length; i++) {
    const member = bankHolders[i];
    const accountNumber = `50100${String(100000 + i)}`;
    const bank = ds.getRepository(UserBankAccount).create({
      userId: member.id,
      accountHolderName: member.fullName,
      bankName: 'State Bank of India',
      accountNumberEncrypted: encryptSecret(accountNumber),
      accountNumberLast4: accountNumber.slice(-4),
      ifscCode: 'SBIN0001234',
      branchName: 'MG Road',
      verificationStatus: 'VERIFIED',
      verifiedAt: new Date(),
      verifiedByUserId: admin.id,
    });
    await ds.getRepository(UserBankAccount).save(bank);
  }
  console.log(`${bankHolders.length} verified bank accounts created`);

  // --- Verified sales + commissions -----------------------------------------
  const saleSellers = [starterMembers[5], starterMembers[8], starterMembers[11], starterMembers[13], starterMembers[3], starterMembers[9]];
  for (let i = 0; i < saleSellers.length; i++) {
    const seller = saleSellers[i];
    const sale = await sales.create(
      {
        invoiceReference: `DEMO-INV-${String(1001 + i)}`,
        planVersionId: starterVersion.id,
        sellerUserId: seller.id,
        productDescription: 'Starter Digital Toolkit - development fixture sale',
        grossAmountPaise: 100000,
        eligibleNetAmountPaise: 100000,
        saleDate: new Date().toISOString().slice(0, 10),
      },
      admin.id,
    );
    await sales.verify(sale.id, { note: 'Development fixture verification' }, admin.id);
  }
  console.log(`${saleSellers.length} verified sales recorded with level income`);

  const premiumSellers = [premiumMembers[2], premiumMembers[4]];
  for (let i = 0; i < premiumSellers.length; i++) {
    const seller = premiumSellers[i];
    const sale = await sales.create(
      {
        invoiceReference: `DEMO-PRM-${String(2001 + i)}`,
        planVersionId: premiumVersion.id,
        sellerUserId: seller.id,
        productDescription: 'Premium Business Suite - development fixture sale',
        grossAmountPaise: 200000,
        eligibleNetAmountPaise: 200000,
        saleDate: new Date().toISOString().slice(0, 10),
      },
      admin.id,
    );
    await sales.verify(sale.id, { note: 'Development fixture verification' }, admin.id);
  }

  await ds.transaction((manager) => engine.settleEligible(admin.id, manager));
  console.log('Commissions settled into available balances (settlement period = 0 days in dev)');

  // --- Withdrawals -----------------------------------------------------------
  const walletRows = await ds.getRepository(Wallet).find();
  const referralCounts = await ds
    .getRepository(User)
    .createQueryBuilder('u')
    .select('u.sponsorId', 'sponsorId')
    .addSelect('COUNT(*)', 'count')
    .where('u.sponsorId IS NOT NULL')
    .groupBy('u.sponsorId')
    .getRawMany<{ sponsorId: string; count: string }>();
  const funded = walletRows
    .filter((row) => BigInt(row.availableBalancePaise) >= 10000n)
    // Withdrawals require MIN_DIRECT_REFERRALS direct referrals; only request
    // from members who meet that rule so the fixtures stay valid.
    .filter(
      (row) =>
        Number(referralCounts.find((c) => c.sponsorId === row.userId)?.count ?? 0) >=
        MIN_DIRECT_REFERRALS,
    )
    .slice(0, 3);
  for (const row of funded) {
    await withdrawals.request(
      row.userId,
      { amountPaise: 10000 },
      { ip: '127.0.0.1', userAgent: 'seed-script' },
    );
  }
  console.log(`${funded.length} pending withdrawal requests created`);

  // --- Summary ---------------------------------------------------------------
  const counts = await ds.query(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE role='MEMBER') AS members,
       (SELECT COUNT(*) FROM matrix_nodes WHERE is_system_root = 0) AS placements,
       (SELECT COUNT(*) FROM epins WHERE status='USED') AS usedPins,
       (SELECT COUNT(*) FROM commissions) AS commissions,
       (SELECT COUNT(*) FROM withdrawal_requests) AS withdrawals`,
  );
  console.log('Seed summary:', counts[0]);
  console.log('');
  console.log('Development logins:');
  console.log(`  Super admin : ${env.seedAdminEmail} / ${env.seedAdminPassword}`);
  console.log(`  Member      : demo1@sana-eic.local / ${env.seedMemberPassword}`);
  console.log(`  Member      : demo6@sana-eic.local / ${env.seedMemberPassword} (has commissions)`);
  console.log('');
  console.log('All seeded financial records are synthetic development fixtures.');

  await ds.destroy();
}

main().catch(async (error) => {
  console.error('Seed failed:', error);
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  process.exit(1);
});
