import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { AppDataSource, buildDataSourceOptions } from '../src/database/data-source';
import { Commission, Sale, User } from '../src/common/entities';
import { CommissionStatus, SaleStatus, UserRole, UserStatus } from '../src/common/enums';
import { hashPassword } from '../src/common/crypto';

const API = '/api/v1';

let app: INestApplication;
let http: any;
let db: DataSource;

let adminToken = '';
let adminId = '';
let sponsorId = '';

const state: Record<string, any> = {};

async function resetDatabase(): Promise<void> {
  const options = buildDataSourceOptions();
  const database = String((options as any).database);
  if (!database.endsWith('_test')) {
    throw new Error(`Refusing to reset non-test database: ${database}`);
  }
  db = new DataSource(options);
  await db.initialize();
  const current = await db.query('SELECT DATABASE() AS db');
  if (String(current[0]?.db) !== database) {
    throw new Error(`Connected to unexpected database: ${current[0]?.db}`);
  }
  const rows: { name: string }[] = await db.query(
    "SELECT TABLE_NAME AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'",
  );
  await db.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const row of rows) {
    if (typeof row.name !== 'string') throw new Error('Could not read a table name');
    await db.query(`DROP TABLE IF EXISTS \`${row.name}\``);
  }
  await db.query('SET FOREIGN_KEY_CHECKS = 1');
  await db.runMigrations({ transaction: 'all' });
}

async function createUser(input: {
  email: string;
  memberCode: string;
  referralCode: string;
  role: UserRole;
  password: string;
  sponsorId?: string | null;
}): Promise<User> {
  const repo = db.getRepository(User);
  const user = repo.create({
    fullName: input.role === UserRole.SUPER_ADMIN ? 'Platform Admin' : `Member ${input.memberCode}`,
    email: input.email,
    mobile: `9${Math.floor(Math.random() * 900000000 + 100000000)}`.slice(0, 10),
    passwordHash: await hashPassword(input.password),
    role: input.role,
    status: UserStatus.ACTIVE,
    memberCode: input.memberCode,
    referralCode: input.referralCode,
    sponsorId: input.sponsorId ?? null,
  });
  return repo.save(user);
}

async function register(input: {
  fullName: string;
  email: string;
  mobile: string;
  sponsorCode?: string;
  password?: string;
}): Promise<{ token: string; user: any; status: number; body: any }> {
  const password = input.password ?? 'Member@12345';
  const res = await request(http)
    .post(`${API}/auth/register`)
    .send({
      fullName: input.fullName,
      email: input.email,
      mobile: input.mobile,
      password,
      confirmPassword: password,
      sponsorCode: input.sponsorCode,
    });
  return { token: res.body?.accessToken ?? '', user: res.body?.user, status: res.status, body: res.body };
}

function auth(token: string): [string, string] {
  return ['Authorization', `Bearer ${token}`];
}

function countCommissions(saleId: string): Promise<number> {
  return db.getRepository(Commission).count({ where: { saleId } });
}

beforeAll(async () => {
  await resetDatabase();

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'ready'] });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  await app.listen(0, '127.0.0.1');
  http = app.getHttpServer();

  const admin = await createUser({
    email: 'admin@e2e.local',
    memberCode: 'ADM900001',
    referralCode: 'ADMINREF',
    role: UserRole.SUPER_ADMIN,
    password: 'Admin@12345',
  });
  adminId = admin.id;

  const sponsor = await createUser({
    email: 'sponsor@e2e.local',
    memberCode: 'SEIC900001',
    referralCode: 'SPONSOR1',
    role: UserRole.MEMBER,
    password: 'Member@12345',
  });
  sponsorId = sponsor.id;

  const login = await request(http)
    .post(`${API}/auth/login`)
    .send({ identifier: 'admin@e2e.local', password: 'Admin@12345' });
  adminToken = login.body.accessToken;

  // Settings write path is exercised here; income itself has no setting —
  // every commission is credited straight to the available balance.
  const settingsPatch = await request(http)
    .patch(`${API}/settings`)
    .set(...auth(adminToken))
    .send({ pinDefaultValidityDays: 365 });
  expect(settingsPatch.status).toBe(200);
});

afterAll(async () => {
  await app?.close();
  await db?.destroy();
});

describe('Authentication and authorization', () => {
  it('rejects a wrong password', async () => {
    const res = await request(http)
      .post(`${API}/auth/login`)
      .send({ identifier: 'admin@e2e.local', password: 'nope-nope' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('INVALID_CREDENTIALS');
  });

  it('registers a member under a sponsor', async () => {
    const res = await register({
      fullName: 'Alice Member',
      email: 'alice@e2e.local',
      mobile: '9000000001',
      sponsorCode: 'SPONSOR1',
    });
    expect(res.status).toBe(201);
    expect(res.user.memberCode).toBeTruthy();
    // IDs are `SEIC` + six random digits — never sequential.
    expect(res.user.memberCode).toMatch(/^SEIC\d{6}$/);
    expect(res.user.sponsorId).toBe(sponsorId);
    state.alice = { token: res.token, user: res.user };
  });

  it('rejects duplicate registration email', async () => {
    const res = await register({
      fullName: 'Alice Again',
      email: 'alice@e2e.local',
      mobile: '9000000002',
      sponsorCode: 'SPONSOR1',
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('MEMBER_EXISTS');
  });

  it('blocks unauthenticated and member access to admin routes', async () => {
    const anonymous = await request(http).get(`${API}/dashboard/admin`);
    expect(anonymous.status).toBe(401);
    const member = await request(http)
      .get(`${API}/dashboard/admin`)
      .set(...auth(state.alice.token));
    expect(member.status).toBe(403);
  });

  it('rejects a bad refresh token', async () => {
    const res = await request(http).post(`${API}/auth/refresh`).send({ refreshToken: 'bogus' });
    expect(res.status).toBe(401);
  });

  it('rotates the refresh token', async () => {
    const login = await request(http)
      .post(`${API}/auth/login`)
      .send({ identifier: 'alice@e2e.local', password: 'Member@12345' });
    expect(login.status).toBe(200);
    const first = login.body.refreshToken;
    const rotated = await request(http).post(`${API}/auth/refresh`).send({ refreshToken: first });
    expect(rotated.status).toBe(200);
    const reused = await request(http).post(`${API}/auth/refresh`).send({ refreshToken: first });
    expect(reused.status).toBe(401);
    expect(rotated.body.user.id).toBe(state.alice.user.id);
  });

  it('returns the current profile from /auth/me', async () => {
    const res = await request(http).get(`${API}/auth/me`).set(...auth(state.alice.token));
    expect(res.status).toBe(200);
    expect(res.body.email).toBe('alice@e2e.local');
  });

  it('changes the password and rejects the old one', async () => {
    const change = await request(http)
      .post(`${API}/auth/change-password`)
      .set(...auth(state.alice.token))
      .send({ currentPassword: 'Member@12345', newPassword: 'Member@54321', confirmPassword: 'Member@54321' });
    expect(change.status).toBe(200);
    const oldLogin = await request(http)
      .post(`${API}/auth/login`)
      .send({ identifier: 'alice@e2e.local', password: 'Member@12345' });
    expect(oldLogin.status).toBe(401);
    const newLogin = await request(http)
      .post(`${API}/auth/login`)
      .send({ identifier: 'alice@e2e.local', password: 'Member@54321' });
    expect(newLogin.status).toBe(200);
    state.alice.token = newLogin.body.accessToken;
  });
});

describe('Plans and immutable versions', () => {
  it('rejects a structure with a missing level row', async () => {
    const res = await request(http)
      .post(`${API}/plans`)
      .set(...auth(adminToken))
      .send({
        name: 'Bad Plan',
        code: 'BAD-1',
        productName: 'Bad',
        productPricePaise: 10000,
        width: 2,
        height: 2,
        commissionMode: 'FIXED',
        eligibleSaleAmountPaise: 10000,
        levels: [{ level: 1, amountPaise: 1000 }],
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('LEVEL_COUNT_MISMATCH');
  });

  it('creates a published plan with real level configuration', async () => {
    const res = await request(http)
      .post(`${API}/plans`)
      .set(...auth(adminToken))
      .send({
        name: 'E2E Matrix Plan',
        code: 'E2E-MAIN',
        productName: 'E2E Product',
        productPricePaise: 20000,
        width: 2,
        height: 3,
        commissionMode: 'FIXED',
        eligibleSaleAmountPaise: 20000,
        levels: [
          { level: 1, amountPaise: 1000 },
          { level: 2, amountPaise: 500 },
          { level: 3, amountPaise: 250 },
        ],
      });
    expect(res.status).toBe(201);
    expect(res.body.versions[0].levels).toHaveLength(3);
    state.mainPlanId = res.body.id;

    const publish = await request(http)
      .post(`${API}/plans/${state.mainPlanId}/publish`)
      .set(...auth(adminToken));
    expect(publish.status).toBe(201);
    expect(publish.body.status).toBe('PUBLISHED');
    state.mainVersionId = publish.body.versionId;
  });

  it('rejects structural changes on a published version', async () => {
    const res = await request(http)
      .patch(`${API}/plans/${state.mainPlanId}`)
      .set(...auth(adminToken))
      .send({ width: 5 });
    expect(res.status).toBe(400);
  });

  it('creates a new draft version and archives the old published version', async () => {
    const created = await request(http)
      .post(`${API}/plans/${state.mainPlanId}/versions`)
      .set(...auth(adminToken))
      .send({ width: 3 });
    expect(created.status).toBe(201);
    expect(created.body.version).toBe(2);

    const publish = await request(http)
      .post(`${API}/plans/${state.mainPlanId}/publish`)
      .set(...auth(adminToken));
    expect(publish.status).toBe(201);
    expect(publish.body.version).toBe(2);

    const versions = await request(http)
      .get(`${API}/plans/${state.mainPlanId}/versions`)
      .set(...auth(adminToken));
    const v1 = versions.body.data.find((v: any) => v.version === 1);
    expect(v1.status).toBe('ARCHIVED');

    // Continue the suite on the currently published version.
    state.mainVersionId = publish.body.versionId;
  });

  it('lists published versions for members', async () => {
    const res = await request(http)
      .get(`${API}/plans/published-versions`)
      .set(...auth(state.alice.token));
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
  });
});

describe('E-PIN activation and matrix placement', () => {
  it('generates PINs and returns raw codes at issuance', async () => {
    const gen = await request(http)
      .post(`${API}/pins/generate`)
      .set(...auth(adminToken))
      .send({ planVersionId: state.mainVersionId, quantity: 2 });
    expect(gen.status).toBe(201);
    expect(gen.body.pins).toHaveLength(2);
    state.unassignedPin = gen.body.pins[0].pin;
    state.rawPin1 = gen.body.pins[1].pin;
    state.generatedPinId = gen.body.pins[1].id;
  });

  it('never lists raw PINs', async () => {
    const list = await request(http)
      .get(`${API}/pins?page=1&limit=50`)
      .set(...auth(adminToken));
    expect(list.status).toBe(200);
    for (const row of list.body.data) {
      expect(row.pin).toBeUndefined();
      expect(row.pinHash).toBeUndefined();
      expect(row.pinLast4).toBeTruthy();
    }
  });

  it('reveals a raw PIN to a super admin', async () => {
    const res = await request(http)
      .get(`${API}/pins/${state.generatedPinId}/reveal`)
      .set(...auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.reference).toBeTruthy();
    expect(res.body.pin).toBe(state.rawPin1);
  });

  it('does not let a member reveal raw PINs', async () => {
    const res = await request(http)
      .get(`${API}/pins/${state.generatedPinId}/reveal`)
      .set(...auth(state.alice.token));
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('FORBIDDEN');
  });

  it('rejects redemption of an unknown PIN', async () => {
    const res = await request(http)
      .post(`${API}/pins/redeem`)
      .set(...auth(state.alice.token))
      .send({ planVersionId: state.mainVersionId, pin: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_PIN');
  });

  it('activates a membership and places the member', async () => {
    const gen = await request(http)
      .post(`${API}/pins/generate`)
      .set(...auth(adminToken))
      .send({ planVersionId: state.mainVersionId, quantity: 1 });
    state.alicePin = gen.body.pins[0].pin;

    const redeem = await request(http)
      .post(`${API}/pins/redeem`)
      .set(...auth(state.alice.token))
      .send({ planVersionId: state.mainVersionId, pin: state.alicePin });
    expect(redeem.status).toBe(200);

    const plans = await request(http).get(`${API}/members/me/plans`).set(...auth(state.alice.token));
    expect(plans.body.data).toHaveLength(1);
    expect(plans.body.data[0].status).toBe('ACTIVE');

    const tree = await request(http)
      .get(`${API}/matrix/my-tree/${state.mainVersionId}`)
      .set(...auth(state.alice.token));
    expect(tree.status).toBe(200);
    expect(tree.body.myNodeId).toBeTruthy();
  });

  it('rejects a second redemption of the same PIN', async () => {
    const res = await request(http)
      .post(`${API}/pins/redeem`)
      .set(...auth(state.alice.token))
      .send({ planVersionId: state.mainVersionId, pin: state.alicePin });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('PIN_ALREADY_USED');
  });

  it('lets any member redeem an available PIN, exactly once under two parallel requests', async () => {
    const dave = await register({
      fullName: 'Dave Member',
      email: 'dave@e2e.local',
      mobile: '9000000005',
      sponsorCode: state.alice.user.referralCode,
    });
    expect(dave.status).toBe(201);
    const gen = await request(http)
      .post(`${API}/pins/generate`)
      .set(...auth(adminToken))
      .send({ planVersionId: state.mainVersionId, quantity: 1 });
    const pin = gen.body.pins[0].pin;
    const redeem = () =>
      request(http)
        .post(`${API}/pins/redeem`)
        .set(...auth(dave.token))
        .send({ planVersionId: state.mainVersionId, pin });
    const [a, b] = await Promise.all([redeem(), redeem()]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);

    const plans = await request(http).get(`${API}/members/me/plans`).set(...auth(dave.token));
    expect(plans.body.data).toHaveLength(1);
  });

  it('rejects a second membership in the same version', async () => {
    const gen = await request(http)
      .post(`${API}/pins/generate`)
      .set(...auth(adminToken))
      .send({ planVersionId: state.mainVersionId, quantity: 1 });
    const res = await request(http)
      .post(`${API}/pins/redeem`)
      .set(...auth(state.alice.token))
      .send({ planVersionId: state.mainVersionId, pin: gen.body.pins[0].pin });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('ALREADY_ENROLLED');
  });

  it('places the sponsor chain in BFS order', async () => {
    const bob = await register({
      fullName: 'Bob Member',
      email: 'bob@e2e.local',
      mobile: '9000000003',
      sponsorCode: state.alice.user.referralCode,
    });
    expect(bob.status).toBe(201);
    state.bob = { token: bob.token, user: bob.user };

    const carol = await register({
      fullName: 'Carol Member',
      email: 'carol@e2e.local',
      mobile: '9000000004',
      sponsorCode: bob.user.referralCode,
    });
    expect(carol.status).toBe(201);
    state.carol = { token: carol.token, user: carol.user };

    for (const member of [state.bob, state.carol]) {
      const gen = await request(http)
        .post(`${API}/pins/generate`)
        .set(...auth(adminToken))
        .send({ planVersionId: state.mainVersionId, quantity: 1 });
      const redeem = await request(http)
        .post(`${API}/pins/redeem`)
        .set(...auth(member.token))
        .send({ planVersionId: state.mainVersionId, pin: gen.body.pins[0].pin });
      expect(redeem.status).toBe(200);
    }

    const tree = await request(http)
      .get(`${API}/matrix/plans/${state.mainVersionId}/tree?depth=5`)
      .set(...auth(adminToken));
    expect(tree.status).toBe(200);
    const aliceNode = tree.body.nodes.find((n: any) => n.member?.id === state.alice.user.id);
    const bobNode = tree.body.nodes.find((n: any) => n.member?.id === state.bob.user.id);
    const carolNode = tree.body.nodes.find((n: any) => n.member?.id === state.carol.user.id);
    expect(bobNode.parentId).toBe(aliceNode.id);
    expect(carolNode.parentId).toBe(bobNode.id);
  });

  it('rejects activation with MATRIX_FULL and keeps the PIN unused', async () => {
    const plan = await request(http)
      .post(`${API}/plans`)
      .set(...auth(adminToken))
      .send({
        name: 'Tiny Plan',
        code: 'E2E-TINY',
        productName: 'Tiny',
        productPricePaise: 1000,
        width: 2,
        height: 1,
        commissionMode: 'FIXED',
        eligibleSaleAmountPaise: 1000,
        levels: [{ level: 1, amountPaise: 100 }],
      });
    expect(plan.status).toBe(201);
    const publish = await request(http)
      .post(`${API}/plans/${plan.body.id}/publish`)
      .set(...auth(adminToken));
    const tinyVersionId = publish.body.versionId;

    // Capacity is width^1 = 2 members.
    const members = [state.alice, state.bob];
    for (const member of members) {
      const gen = await request(http)
        .post(`${API}/pins/generate`)
        .set(...auth(adminToken))
        .send({ planVersionId: tinyVersionId, quantity: 1 });
      const redeem = await request(http)
        .post(`${API}/pins/redeem`)
        .set(...auth(member.token))
        .send({ planVersionId: tinyVersionId, pin: gen.body.pins[0].pin });
      expect(redeem.status).toBe(200);
    }

    const gen = await request(http)
      .post(`${API}/pins/generate`)
      .set(...auth(adminToken))
      .send({ planVersionId: tinyVersionId, quantity: 1 });
    const full = await request(http)
      .post(`${API}/pins/redeem`)
      .set(...auth(state.carol.token))
      .send({ planVersionId: tinyVersionId, pin: gen.body.pins[0].pin });
    expect(full.status).toBe(409);
    expect(full.body.error).toBe('MATRIX_FULL');

    // The PIN stays unused and available to whoever tries next.
    const unused = await request(http)
      .get(`${API}/pins?planVersionId=${tinyVersionId}&status=UNUSED&page=1&limit=20`)
      .set(...auth(adminToken));
    expect(unused.status).toBe(200);
    expect(unused.body.data).toHaveLength(1);
  });

  it('pays referral and level income to the upline when a referred member activates', async () => {
    // Carol is a leaf in the main matrix, so Dana is placed directly under
    // her: level 1 = the sponsor (referral income), level 2 = bob, level 3 = alice.
    const dana = await register({
      fullName: 'Dana Member',
      email: 'dana@e2e.local',
      mobile: '9000000009',
      sponsorCode: state.carol.user.referralCode,
    });
    expect(dana.status).toBe(201);

    const walletsBefore: Record<string, string> = {};
    for (const member of [state.alice, state.bob, state.carol]) {
      const wallet = await request(http).get(`${API}/wallet/balance`).set(...auth(member.token));
      walletsBefore[member.user.id] = wallet.body.availableBalancePaise;
    }

    const gen = await request(http)
      .post(`${API}/pins/generate`)
      .set(...auth(adminToken))
      .send({ planVersionId: state.mainVersionId, quantity: 1 });
    expect(gen.status).toBe(201);
    const pin = gen.body.pins[0];

    const redeem = await request(http)
      .post(`${API}/pins/redeem`)
      .set(...auth(dana.token))
      .send({ planVersionId: state.mainVersionId, pin: pin.pin });
    expect(redeem.status).toBe(200);

    // One auto-verified sale per activation, keyed by the PIN reference.
    const sale = await db
      .getRepository(Sale)
      .findOne({ where: { invoiceReference: `ACT-${pin.reference}` } });
    expect(sale).toBeTruthy();
    expect(sale!.status).toBe(SaleStatus.VERIFIED);
    expect(sale!.sellerUserId).toBe(dana.user.id);

    const commissions = await db
      .getRepository(Commission)
      .find({ where: { saleId: sale!.id }, order: { level: 'ASC' } });
    expect(commissions.map((c) => c.level)).toEqual([1, 2, 3]);
    expect(commissions.map((c) => c.beneficiaryUserId)).toEqual([
      state.carol.user.id,
      state.bob.user.id,
      state.alice.user.id,
    ]);
    expect(commissions.map((c) => c.amountPaise)).toEqual(['1000', '500', '250']);
    expect(commissions.every((c) => c.status === CommissionStatus.AVAILABLE)).toBe(true);

    // Each beneficiary's available balance grew by exactly the credited amount.
    const expected: Record<string, bigint> = {
      [state.carol.user.id]: 1000n,
      [state.bob.user.id]: 500n,
      [state.alice.user.id]: 250n,
    };
    for (const member of [state.alice, state.bob, state.carol]) {
      const wallet = await request(http).get(`${API}/wallet/balance`).set(...auth(member.token));
      const delta = BigInt(wallet.body.availableBalancePaise) - BigInt(walletsBefore[member.user.id]);
      expect(delta).toBe(expected[member.user.id]);
    }
  });
});

describe('Verified sales and level income', () => {
  it('creates a pending sale without paying commissions', async () => {
    const res = await request(http)
      .post(`${API}/sales`)
      .set(...auth(adminToken))
      .send({
        invoiceReference: 'INV-E2E-1',
        planVersionId: state.mainVersionId,
        sellerUserId: state.carol.user.id,
        productDescription: 'E2E sale one',
        grossAmountPaise: 25000,
        eligibleNetAmountPaise: 20000,
        saleDate: new Date().toISOString(),
      });
    expect(res.status).toBe(201);
    state.sale1 = res.body.id;
    expect(await countCommissions(state.sale1)).toBe(0);
  });

  it('pays level income only after verification', async () => {
    const verify = await request(http)
      .post(`${API}/sales/${state.sale1}/verify`)
      .set(...auth(adminToken))
      .send({ note: 'e2e verified' });
    expect(verify.status).toBe(201);
    expect(verify.body.distribution.credited).toBe(2);
    expect(verify.body.distribution.skipped).toBe(0);
    expect(verify.body.distribution.totalPaise).toBe('1500');
    expect(await countCommissions(state.sale1)).toBe(2);

    const level1 = verify.body.distribution.rows.find((r: any) => r.level === 1);
    expect(level1.beneficiaryUserId).toBe(state.bob.user.id);
    expect(level1.amountPaise).toBe('1000');
    // Income is available straight away: no pending hold, no settle step.
    expect(verify.body.distribution.rows.every((r: any) => r.status === 'AVAILABLE')).toBe(true);
  });

  it('does not duplicate commissions when verify is called twice', async () => {
    const res = await request(http)
      .post(`${API}/sales/${state.sale1}/verify`)
      .set(...auth(adminToken))
      .send({});
    expect(res.status).toBe(409);
    expect(await countCommissions(state.sale1)).toBe(2);
  });

  it('records skipped levels and never compresses them', async () => {
    const suspend = await request(http)
      .patch(`${API}/members/${state.bob.user.id}/status`)
      .set(...auth(adminToken))
      .send({ status: 'SUSPENDED', reason: 'e2e skip test' });
    expect(suspend.status).toBe(200);

    const sale = await request(http)
      .post(`${API}/sales`)
      .set(...auth(adminToken))
      .send({
        invoiceReference: 'INV-E2E-2',
        planVersionId: state.mainVersionId,
        sellerUserId: state.carol.user.id,
        productDescription: 'E2E sale two',
        grossAmountPaise: 25000,
        eligibleNetAmountPaise: 20000,
        saleDate: new Date().toISOString(),
      });
    const verify = await request(http)
      .post(`${API}/sales/${sale.body.id}/verify`)
      .set(...auth(adminToken))
      .send({});
    expect(verify.status).toBe(201);
    const level1 = verify.body.distribution.rows.find((r: any) => r.level === 1);
    const level2 = verify.body.distribution.rows.find((r: any) => r.level === 2);
    expect(level1.status).toBe('SKIPPED');
    expect(level1.reason).toContain('SUSPENDED');
    expect(level1.amountPaise).toBe('1000');
    expect(level2.status).toBe('AVAILABLE');
    expect(level2.beneficiaryUserId).toBe(state.alice.user.id);
  });

  it('reverses commissions with compensating entries on refund', async () => {
    const refund = await request(http)
      .post(`${API}/sales/${state.sale1}/refund`)
      .set(...auth(adminToken))
      .send({ reason: 'e2e refund' });
    expect(refund.status).toBe(201);
    expect(refund.body.reversal.reversed).toBe(2);

    const rows = await db.getRepository(Commission).find({ where: { saleId: state.sale1 } });
    expect(rows.filter((r) => r.status === 'REVERSED')).toHaveLength(2);
    const aliceWallet = await request(http)
      .get(`${API}/wallet/balance`)
      .set(...auth(state.alice.token));
    // Alice's available balance is exactly every commission still available
    // for her: the second sale's level-2 credit plus the activation income her
    // downline paid her (the first sale's credits were reversed above).
    const aliceAvailableRows = await db.getRepository(Commission).find({
      where: { beneficiaryUserId: state.alice.user.id, status: CommissionStatus.AVAILABLE },
    });
    expect(aliceAvailableRows.length).toBeGreaterThan(0);
    const expectedAvailable = aliceAvailableRows.reduce((sum, row) => sum + BigInt(row.amountPaise), 0n);
    expect(aliceWallet.body.availableBalancePaise).toBe(expectedAvailable.toString());
    expect(aliceWallet.body.pendingBalancePaise).toBe('0');

    const sale1Rows = await db.getRepository(Commission).find({
      where: { saleId: state.sale1, beneficiaryUserId: state.alice.user.id },
    });
    expect(sale1Rows.length).toBeGreaterThan(0);
    expect(sale1Rows.every((row) => row.status === CommissionStatus.REVERSED)).toBe(true);

    const second = await request(http)
      .post(`${API}/sales/${state.sale1}/refund`)
      .set(...auth(adminToken))
      .send({ reason: 'again' });
    expect(second.status).toBe(409);
  });

  it('pays income immediately, with nothing left for the settle step', async () => {
    const suspendUndo = await request(http)
      .patch(`${API}/members/${state.bob.user.id}/status`)
      .set(...auth(adminToken))
      .send({ status: 'ACTIVE' });
    expect(suspendUndo.status).toBe(200);

    // Income is never parked in the pending bucket any more.
    const pending = await request(http)
      .get(`${API}/commissions?status=PENDING&page=1&limit=50`)
      .set(...auth(adminToken));
    expect(pending.status).toBe(200);
    expect(pending.body.data).toHaveLength(0);

    // The settle endpoint remains for legacy pending rows and is a no-op now.
    const settle = await request(http)
      .post(`${API}/commissions/settle`)
      .set(...auth(adminToken));
    expect(settle.status).toBe(200);
    expect(settle.body.settled).toBe(0);

    // Alice's income is already withdrawable without any approval.
    const wallet = await request(http).get(`${API}/wallet/balance`).set(...auth(state.alice.token));
    expect(BigInt(wallet.body.availableBalancePaise)).toBeGreaterThanOrEqual(500n);
    expect(wallet.body.pendingBalancePaise).toBe('0');
  });
});

describe('Wallet and withdrawals', () => {
  it('enables withdrawals and funds the member with an audited adjustment', async () => {
    const settings = await request(http)
      .patch(`${API}/withdrawals/settings`)
      .set(...auth(adminToken))
      .send({
        withdrawalsEnabled: true,
        minAmountPaise: 1000,
        maxAmountPaise: 1000000,
        feeType: 'FIXED',
        feeValue: '0',
        deductionType: 'FIXED',
        deductionValue: '0',
        requireVerifiedBank: true,
      });
    expect(settings.status).toBe(200);

    // Carol may already hold settled activation income, so fund relative to
    // the balance she has right now.
    const carolBefore = await request(http).get(`${API}/wallet/balance`).set(...auth(state.carol.token));
    state.carolAvailableBase = BigInt(carolBefore.body.availableBalancePaise);

    const adjust = await request(http)
      .post(`${API}/wallet/admin/adjustments`)
      .set(...auth(adminToken))
      .send({
        userId: state.carol.user.id,
        amountPaise: 50000,
        bucket: 'AVAILABLE',
        reason: 'e2e withdrawal funding',
      });
    expect(adjust.status).toBe(201);
    expect(BigInt(adjust.body.wallet.availableBalancePaise)).toBe(state.carolAvailableBase + 50000n);

    // Withdrawals require 3 direct referrals. Carol starts with none.
    const blocked = await request(http)
      .post(`${API}/withdrawals`)
      .set(...auth(state.carol.token))
      .send({ amountPaise: 10000 });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toBe('MIN_DIRECT_REFERRALS');

    for (let i = 0; i < 3; i++) {
      const referral = await register({
        fullName: `Carol Referral ${i + 1}`,
        email: `carol-ref-${i + 1}@e2e.local`,
        mobile: `90000001${String(1 + i).padStart(2, '0')}`,
        sponsorCode: state.carol.user.referralCode,
      });
      expect(referral.status).toBe(201);
    }
  });

  it('requires a verified bank account', async () => {
    const res = await request(http)
      .post(`${API}/withdrawals`)
      .set(...auth(state.carol.token))
      .send({ amountPaise: 10000 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('BANK_DETAILS_REQUIRED');

    const save = await request(http)
      .put(`${API}/banking/me`)
      .set(...auth(state.carol.token))
      .send({
        accountHolderName: 'Carol Member',
        bankName: 'Test Bank',
        accountNumber: '123456789012',
        confirmAccountNumber: '123456789012',
        ifscCode: 'HDFC0001234',
        branchName: 'Test Branch',
      });
    expect(save.status).toBe(200);
    state.bankId = save.body.id;

    const pending = await request(http)
      .post(`${API}/withdrawals`)
      .set(...auth(state.carol.token))
      .send({ amountPaise: 10000 });
    expect(pending.status).toBe(400);
    expect(pending.body.error).toBe('BANK_NOT_VERIFIED');

    const verify = await request(http)
      .post(`${API}/banking/admin/${state.bankId}/verify`)
      .set(...auth(adminToken));
    expect(verify.status).toBe(201);
  });

  it('holds funds on request and rejects overdraft', async () => {
    const requestRes = await request(http)
      .post(`${API}/withdrawals`)
      .set(...auth(state.carol.token))
      .send({ amountPaise: 20000 });
    expect(requestRes.status).toBe(201);
    state.withdrawal1 = requestRes.body.request.id;
    expect(requestRes.body.request.status).toBe('PENDING');

    const wallet = await request(http).get(`${API}/wallet/balance`).set(...auth(state.carol.token));
    expect(BigInt(wallet.body.availableBalancePaise)).toBe(state.carolAvailableBase + 30000n);
    expect(wallet.body.heldBalancePaise).toBe('20000');

    const overdraft = await request(http)
      .post(`${API}/withdrawals`)
      .set(...auth(state.carol.token))
      .send({ amountPaise: 40000 });
    expect(overdraft.status).toBe(400);
    expect(overdraft.body.error).toBe('INSUFFICIENT_BALANCE');
  });

  it('refunds the held amount on rejection', async () => {
    const second = await request(http)
      .post(`${API}/withdrawals`)
      .set(...auth(state.carol.token))
      .send({ amountPaise: 10000 });
    expect(second.status).toBe(201);

    const reject = await request(http)
      .post(`${API}/withdrawals/${second.body.request.id}/reject`)
      .set(...auth(adminToken))
      .send({ reason: 'e2e rejection' });
    expect(reject.status).toBe(201);

    const wallet = await request(http).get(`${API}/wallet/balance`).set(...auth(state.carol.token));
    expect(BigInt(wallet.body.availableBalancePaise)).toBe(state.carolAvailableBase + 30000n);
    expect(wallet.body.heldBalancePaise).toBe('20000');
  });

  it('completes approve, process and mark-paid', async () => {
    const approve = await request(http)
      .post(`${API}/withdrawals/${state.withdrawal1}/approve`)
      .set(...auth(adminToken));
    expect(approve.status).toBe(201);

    const process = await request(http)
      .post(`${API}/withdrawals/${state.withdrawal1}/process`)
      .set(...auth(adminToken))
      .send({ note: 'e2e processing' });
    expect(process.status).toBe(201);

    const paid = await request(http)
      .post(`${API}/withdrawals/${state.withdrawal1}/mark-paid`)
      .set(...auth(adminToken))
      .send({ utrReference: 'UTR-E2E-1' });
    expect(paid.status).toBe(201);
    expect(paid.body.status).toBe('PAID');

    const wallet = await request(http).get(`${API}/wallet/balance`).set(...auth(state.carol.token));
    expect(wallet.body.heldBalancePaise).toBe('0');
    expect(BigInt(wallet.body.availableBalancePaise)).toBe(state.carolAvailableBase + 30000n);
    expect(BigInt(wallet.body.totalWithdrawnPaise)).toBeGreaterThanOrEqual(20000n);
  });
});

describe('Admin dashboards, reports and audit', () => {
  it('returns live admin dashboard totals', async () => {
    const res = await request(http).get(`${API}/dashboard/admin`).set(...auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.stats.totalMembers).toBeGreaterThanOrEqual(4);
    expect(res.body.stats.verifiedSalesCount).toBeGreaterThanOrEqual(1);
    expect(BigInt(res.body.stats.outstandingWalletLiabilityPaise)).toBeGreaterThan(0n);
  });

  it('returns the member dashboard', async () => {
    const res = await request(http).get(`${API}/dashboard/member`).set(...auth(state.alice.token));
    expect(res.status).toBe(200);
    expect(res.body.member.id).toBe(state.alice.user.id);
    expect(res.body.activePlans).toBeGreaterThanOrEqual(2);
  });

  it('exports a report', async () => {
    const res = await request(http).get(`${API}/reports/overview`).set(...auth(adminToken));
    expect(res.status).toBe(200);
  });

  it('records audit entries for critical actions', async () => {
    const res = await request(http)
      .get(`${API}/audit-logs?page=1&limit=100`)
      .set(...auth(adminToken));
    expect(res.status).toBe(200);
    const actions = res.body.data.map((a: any) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining(['PLAN_PUBLISHED', 'EPINS_GENERATED', 'SALE_VERIFIED', 'WITHDRAWAL_PAID']),
    );
  });

  it('health and readiness respond', async () => {
    const health = await request(http).get('/health');
    expect(health.status).toBe(200);
    const ready = await request(http).get('/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.database).toBe('connected');
  });
});

describe('Registration without a sponsor', () => {
  it('creates an inactive, unsponsored member with no matrix position and no income', async () => {
    const res = await register({
      fullName: 'Solo Member',
      email: 'solo@e2e.local',
      mobile: '9000000006',
    });
    expect(res.status).toBe(201);
    expect(res.user.sponsorId).toBeNull();
    expect(res.user.sponsorName).toBeNull();
    expect(res.user.status).toBe('INACTIVE');
    state.solo = { token: res.token, user: res.user };

    const nodes = await db.query('SELECT id FROM matrix_nodes WHERE user_id = ?', [res.user.id]);
    expect(nodes).toHaveLength(0);

    const wallet = await request(http).get(`${API}/wallet/balance`).set(...auth(res.token));
    expect(wallet.body.availableBalancePaise).toBe('0');
    expect(wallet.body.pendingBalancePaise).toBe('0');
  });

  it('treats a whitespace-only sponsor code as no sponsor', async () => {
    const res = await register({
      fullName: 'Blank Sponsor Member',
      email: 'blank-sponsor@e2e.local',
      mobile: '9000000007',
      sponsorCode: '   ',
    });
    expect(res.status).toBe(201);
    expect(res.user.sponsorId).toBeNull();
  });

  it('rejects an invalid sponsor code that was explicitly entered', async () => {
    const res = await register({
      fullName: 'Unknown Sponsor Member',
      email: 'unknown-sponsor@e2e.local',
      mobile: '9000000008',
      sponsorCode: 'NOSUCHCODE',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_SPONSOR');
  });

  it('places the member from the plan version system root on E-PIN activation', async () => {
    const gen = await request(http)
      .post(`${API}/pins/generate`)
      .set(...auth(adminToken))
      .send({ planVersionId: state.mainVersionId, quantity: 1 });
    expect(gen.status).toBe(201);

    const redeem = await request(http)
      .post(`${API}/pins/redeem`)
      .set(...auth(state.solo.token))
      .send({ planVersionId: state.mainVersionId, pin: gen.body.pins[0].pin });
    expect(redeem.status).toBe(200);
    // No sponsor subtree exists, so placement starts from the virtual system root.
    expect(redeem.body.node.strategy).toBe('SYSTEM_ROOT');
    expect(redeem.body.node.parentId).toBeTruthy();

    // With no real parent there is nobody to pay, so no income sale is written.
    const incomeSale = await db
      .getRepository(Sale)
      .findOne({ where: { invoiceReference: `ACT-${gen.body.pins[0].reference}` } });
    expect(incomeSale).toBeNull();

    const me = await request(http).get(`${API}/auth/me`).set(...auth(state.solo.token));
    expect(me.body.status).toBe('ACTIVE');

    const nodes = await db.query('SELECT id FROM matrix_nodes WHERE user_id = ?', [state.solo.user.id]);
    expect(nodes).toHaveLength(1);
  });
});
