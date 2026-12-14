// End-to-end smoke test against the running API. Run: node script/smoke.mjs
const BASE = process.env.SMOKE_BASE ?? 'http://127.0.0.1:3000/api/v1';

let pass = 0;
let fail = 0;
const results = [];

function check(name, condition, detail = '') {
  if (condition) {
    pass += 1;
    results.push(`PASS  ${name}`);
  } else {
    fail += 1;
    results.push(`FAIL  ${name}  ${detail}`);
  }
}

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, body: json };
}

function errMessage(body) {
  if (!body) return 'no body';
  return JSON.stringify(body.error ?? body.message ?? body);
}

async function login(identifier, password) {
  const r = await call('POST', '/auth/login', { identifier, password });
  return r;
}

const summary = async () => {
  console.log(results.join('\n'));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
};

// 1. Auth
const adminLogin = await login('admin@sana-eic.local', 'Admin@12345');
check('admin login 200', adminLogin.status === 200, errMessage(adminLogin.body));
const admin = adminLogin.body.accessToken;

const badLogin = await login('admin@sana-eic.local', 'wrong-password');
check('bad password rejected 401', badLogin.status === 401, String(badLogin.status));

const memberList = await call('GET', '/members?page=1&limit=100', undefined, admin);
const fundable = (memberList.body?.data ?? []).find((m) => Number(m.availableBalancePaise) >= 10000);
check('found funded member for withdrawal test', Boolean(fundable), JSON.stringify(memberList.body).slice(0, 200));
const memberLogin = await login(fundable.email, 'Member@12345');
check('member login 200', memberLogin.status === 200, errMessage(memberLogin.body));
const member = memberLogin.body.accessToken;
const memberUser = memberLogin.body.user;

const noAuth = await call('GET', '/dashboard/admin');
check('admin route without token 401', noAuth.status === 401, String(noAuth.status));

const memberOnAdmin = await call('GET', '/dashboard/admin', undefined, member);
check('member on admin route 403', memberOnAdmin.status === 403, String(memberOnAdmin.status));

// 2. Admin dashboard + plans
const dash = await call('GET', '/dashboard/admin', undefined, admin);
check('admin dashboard 200', dash.status === 200, errMessage(dash.body));
check('dashboard has real totals', dash.body?.stats?.totalMembers >= 20, JSON.stringify(dash.body?.stats ?? {}).slice(0, 200));

const plans = await call('GET', '/plans?page=1&limit=50', undefined, admin);
check('admin plans list 200', plans.status === 200, errMessage(plans.body));

const published = await call('GET', '/plans/published-versions', undefined, admin);
check('published versions 200', published.status === 200, errMessage(published.body));
const versions = Array.isArray(published.body) ? published.body : published.body?.data ?? [];
const premiumVersion = versions.find((v) => v.commissionMode === 'PERCENTAGE');
const starterVersion = versions.find((v) => v.commissionMode === 'FIXED');
check('found published versions', Boolean(premiumVersion && starterVersion), JSON.stringify(versions).slice(0, 200));

// 3. Registration under sponsor demo1
const uniq = Date.now().toString().slice(-7);
const register = await call('POST', '/auth/register', {
  fullName: 'Smoke Tester',
  mobile: `9${uniq}0`.slice(0, 10),
  email: `smoke${uniq}@example.com`,
  password: 'Smoke@12345',
  confirmPassword: 'Smoke@12345',
  sponsorCode: memberUser.referralCode,
});
check('register new member 201/200', register.status === 201 || register.status === 200, errMessage(register.body));
const newUser = register.body?.user ?? register.body;
const newToken = register.body?.accessToken;

// New member logs in (in case register did not return a token)
let applicantToken = newToken;
let applicantId = newUser?.id;
if (!applicantToken) {
  const l = await login(`smoke${uniq}@example.com`, 'Smoke@12345');
  applicantToken = l.body?.accessToken;
  applicantId = l.body?.user?.id;
}
check('new member has token and id', Boolean(applicantToken && applicantId));

const beforePlans = await call('GET', '/members/me/plans', undefined, applicantToken);
check('new member has no plan before activation', (beforePlans.body?.data ?? beforePlans.body ?? []).length === 0, errMessage(beforePlans.body));

// 4. PIN generate (raw PIN returned once, revealable later)
const gen = await call('POST', '/pins/generate', {
  planVersionId: starterVersion.id,
  quantity: 1,
}, admin);
check('generate PIN 201/200', gen.status === 201 || gen.status === 200, errMessage(gen.body));
const rawPin = gen.body?.pins?.[0]?.pin ?? gen.body?.pins?.[0]?.rawPin ?? gen.body?.pins?.[0]?.code;
check('PIN returned once at issuance', typeof rawPin === 'string' && rawPin.length >= 8, JSON.stringify(gen.body).slice(0, 300));

// 5. Redeem PIN => activation + placement, atomic
let redeem;
if (rawPin) {
  redeem = await call('POST', '/pins/redeem', { planVersionId: starterVersion.id, pin: rawPin }, applicantToken);
  check('PIN redeem 200/201', redeem.status === 200 || redeem.status === 201, errMessage(redeem.body));
} else {
  check('PIN redeem skipped (no raw pin)', false, 'no raw pin in generate response');
}

const afterPlans = await call('GET', '/members/me/plans', undefined, applicantToken);
const planRows = afterPlans.body?.data ?? afterPlans.body ?? [];
check('active membership after activation', planRows.length === 1, errMessage(afterPlans.body));

const myTree = await call('GET', `/matrix/my-tree/${starterVersion.id}`, undefined, applicantToken);
check('member matrix node exists', myTree.status === 200 && Boolean(myTree.body?.myNodeId), errMessage(myTree.body));

// 6. Double redemption must fail without consuming anything
if (rawPin) {
  const again = await call('POST', '/pins/redeem', { planVersionId: starterVersion.id, pin: rawPin }, applicantToken);
  check('reused PIN rejected', again.status === 400 || again.status === 409, `${again.status} ${errMessage(again.body)}`);
}

// The admin can reveal a stored raw PIN later (audited)
const gen2 = await call('POST', '/pins/generate', { planVersionId: starterVersion.id, quantity: 1 }, admin);
const rawPin2 = gen2.body?.pins?.[0]?.pin ?? gen2.body?.pins?.[0]?.rawPin ?? gen2.body?.pins?.[0]?.code;
const pinId2 = gen2.body?.pins?.[0]?.id;
if (pinId2) {
  const reveal = await call('GET', `/pins/${pinId2}/reveal`, undefined, admin);
  check('reveal returns the stored raw PIN', reveal.status === 200 && reveal.body?.pin === rawPin2, `${reveal.status} ${errMessage(reveal.body)}`);
} else {
  check('reveal skipped (no pin id)', false, JSON.stringify(gen2.body).slice(0, 300));
}

// 7. Sale + verification + commission distribution
const sale = await call('POST', '/sales', {
  invoiceReference: `SMOKE-${uniq}`,
  planVersionId: starterVersion.id,
  sellerUserId: newUser?.id ?? applicantId,
  productDescription: 'Smoke test product',
  grossAmountPaise: 200000,
  eligibleNetAmountPaise: 180000,
  saleDate: new Date().toISOString(),
}, admin);
check('create sale 201/200', sale.status === 201 || sale.status === 200, errMessage(sale.body));
const saleId = sale.body?.id;

const pendingCommissions = await call('GET', '/commissions?page=1&limit=50', undefined, admin);
const commissionsBefore = pendingCommissions.body?.meta?.total ?? 0;

const verify = await call('POST', `/sales/${saleId}/verify`, { note: 'smoke verified' }, admin);
check('verify sale 200/201', verify.status === 200 || verify.status === 201, errMessage(verify.body));

const commissionsAfter = await call('GET', '/commissions?page=1&limit=100', undefined, admin);
const commissionsAfterTotal = commissionsAfter.body?.meta?.total ?? 0;
check('commissions created for verified sale', commissionsAfterTotal > commissionsBefore, `${commissionsBefore} -> ${commissionsAfterTotal}`);

const saleRow = (commissionsAfter.body?.data ?? []).find((c) => c.invoiceReference === `SMOKE-${uniq}`);
check('commission rows linked to sale', Boolean(saleRow), 'no row for invoice');

// Duplicate verify must not create duplicate commissions
const verifyAgain = await call('POST', `/sales/${saleId}/verify`, {}, admin);
check('second verify rejected or harmless', verifyAgain.status >= 400 || verifyAgain.status === 200, String(verifyAgain.status));
const commissionsFinal = await call('GET', '/commissions?page=1&limit=100', undefined, admin);
check('no duplicate commissions after re-verify', (commissionsFinal.body?.meta?.total ?? 0) === commissionsAfterTotal);

// 8. Matrix view for admin
const tree = await call('GET', `/matrix/plans/${starterVersion.id}/tree?depth=5`, undefined, admin);
check('matrix tree 200', tree.status === 200, errMessage(tree.body));
check('matrix tree has nodes', (tree.body?.nodes ?? []).length > 1, String(tree.body?.nodes?.length));

// 9. Withdrawal lifecycle on demo1 (has verified bank in seed)
const preview = await call('GET', '/withdrawals/preview?amountPaise=10000', undefined, member);
check('withdrawal preview 200', preview.status === 200, errMessage(preview.body));
check('preview computes fee and net', preview.body?.netAmountPaise && preview.body?.feePaise !== undefined, JSON.stringify(preview.body).slice(0, 200));

const balance = await call('GET', '/wallet/balance', undefined, member);
check('wallet balance 200', balance.status === 200, errMessage(balance.body));

const overdraft = await call('POST', '/withdrawals', { amountPaise: 99999999999 }, member);
check('overdraft withdrawal rejected', overdraft.status === 400 || overdraft.status === 409, `${overdraft.status} ${errMessage(overdraft.body)}`);

const wd = await call('POST', '/withdrawals', { amountPaise: 10000 }, member);
check('withdrawal request 201/200', wd.status === 201 || wd.status === 200, errMessage(wd.body));
const wdId = wd.body?.id;

if (wdId) {
  const held = await call('GET', '/wallet/balance', undefined, member);
  check('funds moved to held after request', held.body?.heldBalancePaise !== '0', JSON.stringify(held.body).slice(0, 200));

  const approve = await call('POST', `/withdrawals/${wdId}/approve`, {}, admin);
  check('approve withdrawal 200/201', approve.status === 200 || approve.status === 201, errMessage(approve.body));
  const process = await call('POST', `/withdrawals/${wdId}/process`, { note: 'smoke process' }, admin);
  check('process withdrawal 200/201', process.status === 200 || process.status === 201, errMessage(process.body));
  const paid = await call('POST', `/withdrawals/${wdId}/mark-paid`, { utrReference: `UTR${uniq}`, note: 'smoke paid' }, admin);
  check('mark paid 200/201', paid.status === 200 || paid.status === 201, errMessage(paid.body));
  check('withdrawal ends PAID', paid.body?.status === 'PAID', errMessage(paid.body));
}

// 10. Reports and audit
const report = await call('GET', '/reports/overview', undefined, admin);
check('reports overview 200', report.status === 200, errMessage(report.body));
const audit = await call('GET', '/audit-logs?page=1&limit=5', undefined, admin);
check('audit log 200', audit.status === 200, errMessage(audit.body));

// 11. Admin structural change on published version must be refused
const detail = await call('GET', `/plans/${starterVersion.planId}`, undefined, admin);
check('plan detail 200', detail.status === 200, errMessage(detail.body));
const patchVersion = await call('PATCH', `/plans/${starterVersion.planId}`, { width: 9 }, admin);
check('structural change on published plan rejected', patchVersion.status === 400 || patchVersion.status === 409, `${patchVersion.status} ${errMessage(patchVersion.body)}`);

await summary();
