import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import mysql from 'mysql2/promise';

const database = new URL(process.env.DATABASE_URL);
const origin = new URL(process.env.TEST_ORIGIN);
if (!['127.0.0.1', 'localhost'].includes(database.hostname) || database.pathname !== '/fmic_test' ||
    !['127.0.0.1', 'localhost'].includes(origin.hostname)) {
  throw new Error('Use a disposable local database named fmic_test and a local application server.');
}

const password = () => randomBytes(24).toString('base64url');
const ids = ['ADMIN', 'CEO', 'ACCOUNTING', 'SUPERVISOR', 'TECHNICIAN', 'UNASSIGNED'];
const employees = Object.fromEntries(ids.map(role => [role, {
  id: randomUUID(), code: role === 'ADMIN' ? 'FMIC01' : role === 'CEO' ? 'FMIC02' : randomBytes(12).toString('hex'),
  initial: password(), permanent: password(),
}]));
const date = '2026-01-10';
const json = { 'Content-Type': 'application/json' };

async function request(path, { method = 'GET', cookie, body, headers } = {}) {
  const response = await fetch(new URL(path, origin), {
    method,
    headers: { ...json, origin: origin.origin, ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.status,
    body: await response.json().catch(() => null),
    rawCookie: response.headers.get('set-cookie'),
    cookie: response.headers.get('set-cookie')?.split(';')[0],
    cache: response.headers.get('cache-control'),
  };
}
async function expect(status, path, options) {
  const response = await request(path, options);
  assert.equal(response.status, status, `${options?.method ?? 'GET'} ${path}: ${JSON.stringify(response.body)}`);
  return response;
}
const auth = '/api/auth';
const login = (employee, secret = employee.permanent) => request(auth + '/login', {
  method: 'POST', body: { employeeCode: employee.code, password: secret },
});
async function activate(employee) {
  const temporary = await login(employee, employee.initial);
  assert.equal(temporary.status, 200);
  assert.equal(temporary.body.user.mustChangePassword, true);
  assert.match(temporary.rawCookie, /HttpOnly/i);
  assert.match(temporary.rawCookie, /SameSite=strict/i);
  if (temporary.cookie.startsWith('__Host-')) assert.match(temporary.rawCookie, /Secure/i);
  await expect(403, '/api/employees', { cookie: temporary.cookie });
  await expect(200, auth + '/password', { method: 'POST', cookie: temporary.cookie,
    body: { currentPassword: employee.initial, password: employee.permanent } });
  assert.equal((await expect(200, auth + '/session', { cookie: temporary.cookie })).body.user, null);
  const permanent = await login(employee);
  assert.equal(permanent.status, 200);
  assert.equal(permanent.body.user.mustChangePassword, false);
  return permanent.cookie;
}

function cli(operation, employee) {
  return spawnSync(process.execPath, ['scripts/access.mjs', operation, ...(employee ? [employee.code] : [])], {
    input: employee ? employee.initial + '\n' : undefined,
    encoding: 'utf8',
  });
}

test('employee sign-in, session revocation, and role/employee isolation', async t => {
  const db = await mysql.createConnection(database.href);
  const [[existing]] = await db.query('SELECT count(*) AS total FROM Employee');
  assert.equal(existing.total, 0, 'the integration test requires an empty disposable employee table');
  try {
    const admin = employees.ADMIN;
    const tech = employees.TECHNICIAN;
    const unassigned = employees.UNASSIGNED;
    for (const employee of Object.values(employees)) {
      await db.execute(`
        INSERT INTO Employee (id, employeeCode, fullName, email, passwordHash, nationality, iqamaOrNationalId,
          idExpiryDate, jobTitle, department, iban, basicSalary, housingAllowance, transportAllowance, joinDate, updatedAt)
        VALUES (?, ?, ?, ?, 'legacy-data', 'SA', ?, NOW(), 'Staff', 'Operations', '', 2400, 0, 0, NOW(), NOW())`,
      [employee.id, employee.code, employee.code, employee.code + '@example.test', employee.id]);
    }
    const depositId = randomUUID();
    const privateId = randomUUID();
    await db.execute(`
      INSERT INTO CustodyTransaction (id, employeeId, type, amount, description, status) VALUES
        (?, ?, 'DEPOSIT', 100, 'Existing assigned deposit', 'APPROVED'),
        (?, ?, 'DEPOSIT', 200, 'Existing unassigned deposit', 'APPROVED')`,
    [depositId, tech.id, privateId, unassigned.id]);

    await t.test('migration is repeatable and preserves existing records', async () => {
      for (let i = 0; i < 2; i++) {
        const migration = cli('migrate');
        assert.equal(migration.status, 0, migration.stderr);
      }
      const [[record]] = await db.execute('SELECT passwordHash FROM Employee WHERE id = ?', [admin.id]);
      assert.equal(record.passwordHash, 'legacy-data');
      const [[transaction]] = await db.execute('SELECT amount FROM CustodyTransaction WHERE id = ?', [depositId]);
      assert.equal(transaction.amount, '100.00');
    });

    await t.test('no registration, anonymous reads or header impersonation', async () => {
      for (const module of ['employees', 'custody', 'overtime', 'leaves', 'accounts', 'performance-reviews']) {
        await expect(401, '/api/' + module, { headers: { 'x-actor-id': admin.id, 'x-actor-role': 'ADMIN' } });
      }
      await expect(404, auth + '/register', { method: 'POST', body: {} });
      await expect(403, auth + '/login', { method: 'POST', body: {}, headers: { origin: 'https://other.example' } });
      assert.equal((await login(admin, admin.initial)).status, 401);
    });

    const setup = cli('bootstrap', admin);
    assert.equal(setup.status, 0, setup.stderr);
    assert.notEqual(cli('bootstrap', employees.CEO).status, 0);
    const cookies = { ADMIN: await activate(admin) };
    const activateAccount = async role => {
      const employee = employees[role];
      await expect(201, '/api/accounts', { method: 'POST', cookie: cookies.ADMIN,
        body: { employeeId: employee.id, role: role === 'UNASSIGNED' ? 'TECHNICIAN' : role,
          enabled: true, password: employee.initial, assignmentIds: role === 'SUPERVISOR' ? [tech.id] : [] } });
      cookies[role] = await activate(employee);
    };
    for (const role of ids.slice(1)) await activateAccount(role);

    await t.test('read scope, cache control and private fields', async () => {
      for (const role of ids) {
        const result = await expect(200, '/api/employees', { cookie: cookies[role] });
        const expected = role === 'TECHNICIAN' || role === 'UNASSIGNED' ? [employees[role].id]
          : role === 'SUPERVISOR' ? [employees.SUPERVISOR.id, tech.id]
          : Object.values(employees).map(employee => employee.id);
        assert.deepEqual(result.body.employees.map(e => e.id).sort(), expected.sort());
        assert.match(result.cache, /no-store/);
        assert.ok(result.body.employees.every(e => !('passwordHash' in e)));
        if (role === 'SUPERVISOR') {
          const scoped = result.body.employees.find(e => e.id === tech.id);
          assert.ok(!('iban' in scoped) && !('basicSalary' in scoped));
        }
      }
      for (const role of ['TECHNICIAN', 'SUPERVISOR']) {
        const response = await expect(200, '/api/custody', { cookie: cookies[role] });
        assert.deepEqual(response.body.transactions.map(item => item.id), [depositId]);
      }
    });

    await t.test('accounting may attach an invoice to the correct employee deposit', async () => {
      const cookie = cookies.ACCOUNTING;
      const body = { employeeId: tech.id, type: 'SETTLEMENT', amount: 50, description: 'Invoice', parentCustodyId: depositId };
      await expect(403, '/api/custody', { method: 'POST', cookie, body: { ...body, type: 'RETURN' } });
      await expect(403, '/api/custody', { method: 'POST', cookie, body: { ...body, parentCustodyId: undefined } });
      await expect(400, '/api/custody', { method: 'POST', cookie, body: { ...body, employeeId: unassigned.id } });
      await expect(201, '/api/custody', { method: 'POST', cookie, body });
      await expect(403, `/api/custody/${depositId}`, { method: 'DELETE', cookie });
      await expect(403, '/api/accounts', { cookie });
    });

    await t.test('overtime and leave writes are authorized per employee', async () => {
      const body = { employeeId: tech.id, date, hours: 1, reason: 'Test record', calculatedPay: 99999, multiplier: 100 };
      await expect(403, '/api/overtime', { method: 'POST', cookie: cookies.SUPERVISOR, body: { ...body, employeeId: unassigned.id } });
      await expect(403, '/api/overtime', { method: 'POST', cookie: cookies.TECHNICIAN, body });
      const log = (await expect(201, '/api/overtime', { method: 'POST', cookie: cookies.SUPERVISOR, body })).body.log;
      assert.equal(log.calculatedPay, null);
      const [[stored]] = await db.execute('SELECT calculatedPay FROM OvertimeLog WHERE id = ?', [log.id]);
      assert.equal(stored.calculatedPay, '15.00');
      await expect(403, `/api/overtime/${log.id}`, { method: 'PATCH', cookie: cookies.SUPERVISOR, body: { status: 'PAID' } });
      await expect(200, `/api/overtime/${log.id}`, { method: 'PATCH', cookie: cookies.CEO, body: { status: 'PAID' } });
      const leave = { employeeId: tech.id, startDate: date, endDate: date, reason: 'Test record' };
      await expect(403, '/api/leaves', { method: 'POST', cookie: cookies.TECHNICIAN, body: { ...leave, employeeId: unassigned.id } });
      const created = (await expect(201, '/api/leaves', { method: 'POST', cookie: cookies.TECHNICIAN, body: { ...leave, totalDays: 30 } })).body.leave;
      assert.equal(created.totalDays, 1);
      await expect(403, `/api/leaves/${created.id}`, { method: 'PATCH', cookie: cookies.TECHNICIAN, body: { status: 'APPROVED' } });
      await expect(200, `/api/leaves/${created.id}`, { method: 'PATCH', cookie: cookies.ADMIN, body: { status: 'APPROVED' } });
      const response = await expect(200, `/api/leaves?employeeId=${tech.id}`, { cookie: cookies.UNASSIGNED });
      assert.deepEqual(response.body.leaves, []);
      assert.deepEqual((await expect(200, '/api/overtime', { cookie: cookies.UNASSIGNED })).body.logs, []);
    });

    await t.test('performance reviews enforce assignment and employee visibility', async () => {
      for (let i = 0; i < 2; i++) {
        const migration = cli('migrate-reviews');
        assert.equal(migration.status, 0, migration.stderr);
      }
      const path = '/api/performance-reviews';
      const assignment = [employees.SUPERVISOR.id, tech.id];
      const common = ['safety', 'attendance', 'productivity', 'teamwork', 'tools'];
      const criteria = ids => Object.fromEntries(ids.map((id, index) =>
        [id, { score: index === 0 ? 4 : index === 1 ? 5 : null, example: id }]));
      const followUp = { strength: 'Accuracy', improvement: '', action: '', target: '',
        employeeComments: 'Understood', owner: '', reviewDate: '' };
      const evaluation = { template: 'technician', criteria: criteria([...common, 'checks', 'installation', 'finish']), followUp };
      const body = { employeeId: tech.id, cadence: 'WEEKLY', periodEnd: date, site: 'Test site', evaluation };
      const post = (role, status, payload = body) => expect(status, path, { method: 'POST', cookie: cookies[role], body: payload });

      await post('ADMIN', 403);
      await post('CEO', 403);
      await post('TECHNICIAN', 403);
      await post('ACCOUNTING', 403);
      await post('SUPERVISOR', 403, { ...body, employeeId: unassigned.id });
      await post('SUPERVISOR', 400, { ...body, periodEnd: '2026-02-30' });
      await post('SUPERVISOR', 400, { ...body, evaluation: { ...evaluation, criteria: {} } });
      const queue = path + '?team=1&cadence=WEEKLY&periodEnd=' + date;
      const team = () => expect(200, queue, { cookie: cookies.SUPERVISOR });
      await expect(403, queue, { cookie: cookies.TECHNICIAN });
      assert.deepEqual((await team()).body.team, [{ employeeId: tech.id, closed: false }]);
      const review = (await post('SUPERVISOR', 201)).body.id;
      await post('SUPERVISOR', 409);
      const worker = await post('SUPERVISOR', 201, { ...body, cadence: 'THREE_DAY', evaluation: {
        ...evaluation, template: 'worker', criteria: criteria([...common, 'preparation', 'materials', 'housekeeping']),
      } });
      assert.deepEqual((await team()).body.team, [{ employeeId: tech.id, closed: true }]);
      const workerResult = await expect(200, path + '?cadence=THREE_DAY', { cookie: cookies.CEO });
      assert.equal(workerResult.body.reviews[0].id, worker.body.id);
      assert.equal(workerResult.body.reviews[0].evaluation.template, 'worker');
      await expect(404, path, { method: 'PATCH', cookie: cookies.SUPERVISOR, body: { id: review } });
      await expect(200, path, { method: 'PATCH', cookie: cookies.TECHNICIAN, body: { id: review } });

      for (const role of ['ADMIN', 'CEO', 'SUPERVISOR', 'TECHNICIAN']) {
        const response = await expect(200, path + '?cadence=WEEKLY', { cookie: cookies[role] });
        assert.deepEqual(response.body.reviews.map(entry => entry.id), [review]);
        const report = response.body.reviews[0];
        assert.equal(report.feedback, '');
        assert.equal(report.rating, 4.5);
        assert.equal(report.evaluation.criteria.productivity.score, null);
        assert.equal(report.evaluation.followUp.employeeComments, 'Understood');
        assert.ok(report.evaluation.acknowledgedAt);
        assert.match(response.cache, /no-store/);
      }
      for (const role of ['ACCOUNTING', 'UNASSIGNED']) {
        const response = await expect(200, path + '?employeeId=' + tech.id, { cookie: cookies[role] });
        assert.deepEqual(response.body.reviews, []);
      }

      await db.execute('DELETE FROM AuthAssignment WHERE supervisorId = ? AND employeeId = ?', assignment);
      try {
        const hidden = await expect(200, path, { cookie: cookies.SUPERVISOR });
        assert.deepEqual(hidden.body.reviews, []);
        await post('SUPERVISOR', 403, { ...body, periodEnd: '2026-01-11' });
        assert.equal((await expect(200, path, { cookie: cookies.TECHNICIAN })).body.reviews.length, 2);
      } finally {
        await db.execute('INSERT INTO AuthAssignment (supervisorId, employeeId) VALUES (?, ?)', assignment);
      }
    });

    await t.test('employee codes are assigned atomically and remain immutable', async () => {
      await db.query('DELETE FROM EmployeeCodeSequence').catch(error => {
        if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
      });
      const path = '/api/employees';
      const cookie = cookies.ADMIN;
      const records = [randomUUID(), randomUUID(), randomUUID()];
      try {
        const payload = id => ({ id, employeeCode: 'FMIC99', fullName: 'Sequence Test',
          email: id + '@example.test', basicSalary: 1000, iqamaOrNationalId: id });
        const migrate = cli('migrate-employee-codes');
        assert.equal(migrate.status, 0, migrate.stderr);
        const created = await Promise.all(records.slice(0, 2).map(id => expect(201, path,
          { method: 'POST', cookie, body: payload(id) })));
        assert.deepEqual(created.map(result => result.body.employee.employeeCode).sort(), ['FMIC03', 'FMIC04']);
        const employee = created.find(result => result.body.employee.employeeCode === 'FMIC04').body.employee;
        await expect(400, path + '/' + employee.id, { method: 'PATCH', cookie, body: { employeeCode: 'FMIC99' } });
        await expect(409, path, { method: 'POST', cookie, body: { ...payload(records[2]), email: employee.email } });
        await expect(200, path + '/' + employee.id, { method: 'DELETE', cookie });
        const rerun = cli('migrate-employee-codes');
        assert.equal(rerun.status, 0, rerun.stderr);
        const next = await expect(201, path, { method: 'POST', cookie, body: payload(records[2]) });
        assert.equal(next.body.employee.employeeCode, 'FMIC05');
      } finally {
        await db.query('DELETE FROM Employee WHERE id IN (?)', [records]);
      }
    });

    await t.test('attendance GPS, roles, corrections, reports and concurrency', async () => {
      const [migrate, rerun] = [cli('migrate-attendance'), cli('migrate-attendance')];
      assert.equal(migrate.status, 0, migrate.stderr);
      assert.equal(rerun.status, 0, rerun.stderr);
      const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
      const module = '/api/attendance';
      const send = (role, status, path, body, method = 'POST') =>
        expect(status, module + path, { method, cookie: cookies[role], body });
      const query = (role, status, path = '') => expect(status, module+path,{cookie:cookies[role]});
      for (const role of ['ACCOUNTING','TECHNICIAN','SUPERVISOR']) {
        await send(role,403,'/location-picker',{action:'import',value:'24.7136, 46.6753'});
        await send(role,403,'/location-picker',{action:'search',value:'Riyadh'});
      }
      const imported = await send('CEO',200,'/location-picker',{action:'import',value:'24.7136, 46.6753'});
      assert.deepEqual(imported.body,{latitude:24.7136,longitude:46.6753});
      await send('ADMIN',422,'/location-picker',{action:'import',value:'https://www.google.com/maps/@24.7136,46.6753,18z'});
      await send('ADMIN',422,'/location-picker',{action:'import',value:'https://maps.app.goo.gl.evil.example/location'});
      await send('ADMIN',400,'/location-picker',{action:'search',value:'x'});
      const schedule = { name:'Test warehouse', type:'WAREHOUSE', project:'Flooring', address:'Riyadh', latitude:24.7136,
        longitude:46.6753, radius:150, active:true, supervisorId:employees.SUPERVISOR.id, notes:'',
        employeeIds:[tech.id,admin.id], days:127,startMinute:0,endMinute:1439,breakMinutes:0,graceMinutes:10 };
      await query('TECHNICIAN',200,'/clock');
      await expect(401,module+'/clock');
      for(const role of ['ACCOUNTING','TECHNICIAN','SUPERVISOR']) await send(role,403,'/locations',schedule);
      const site=(await send('CEO',201,'/locations',schedule)).body.id;
      const other=(await send('ADMIN',201,'/locations',{...schedule,name:'Test project',type:'PROJECT_SITE',employeeIds:[unassigned.id]})).body.id;
      const openSite=(await send('ADMIN',201,'/locations',{...schedule,name:'Open site',employeeIds:undefined})).body.id;
      const denied=(await send('ADMIN',201,'/locations',{...schedule,name:'Inactive project',active:false,employeeIds:undefined})).body.id;
      const punch=(locationId=site, overrides={})=>({
        action:'IN',locationId,requestId:randomUUID(),latitude:schedule.latitude,longitude:schedule.longitude,
        accuracy:5,readingAt:Date.now(),...overrides,
      });
      const clockSites=(await query('TECHNICIAN',200,'/clock')).body.sites;
      assert.ok(clockSites.some(location=>location.id===other));
      assert.ok(clockSites.some(location=>location.id===openSite));
      assert.ok(!clockSites.some(location=>location.id===denied));
      await send('TECHNICIAN',403,'/clock',punch(denied));
      await send('TECHNICIAN',422,'/clock',punch(openSite,{latitude:25}));
      await send('TECHNICIAN',422,'/clock',punch(site,{accuracy:5000}));
      await send('TECHNICIAN',422,'/clock',punch(site,{readingAt:Date.now()-600000}));
      await send('TECHNICIAN',400,'/clock',punch(site,{latitude:91}));
      const attempts = [punch(), punch()];
      const races=await Promise.all(attempts.map(body=>request(module+'/clock',{method:'POST',cookie:cookies.TECHNICIAN,body})));
      assert.deepEqual(races.map(r=>r.status).sort(),[201,409]);
      const id=races.find(r=>r.status===201).body.id;
      await send('TECHNICIAN',409,'/clock',punch());
      await send('TECHNICIAN',409,'/clock',punch(other,{action:'OUT',sessionId:id}));
      await send('TECHNICIAN',201,'/clock',punch(site,{action:'OUT',sessionId:id}));
      await send('TECHNICIAN',409,'/clock',punch(site,{action:'OUT',sessionId:id}));
      await send('TECHNICIAN',409,'/clock',attempts.find(body=>body.requestId===id));
      const second=(await send('TECHNICIAN',201,'/clock',punch(other))).body.id;
      await send('TECHNICIAN',201,'/clock',punch(other,{action:'OUT',sessionId:second}));
      const row=(await query('TECHNICIAN',200,'?employeeId='+tech.id)).body.rows[0];
      assert.equal(row.visits.length,2);
      assert.ok(row.states.includes('Checked Out'));
      assert.equal((await query('TECHNICIAN',200,'?employeeId='+admin.id)).body.rows.length,0);
      assert.equal((await query('SUPERVISOR',200,'?employeeId='+unassigned.id)).body.rows.length,0);
      assert.equal((await query('ACCOUNTING',200,'?details=1')).body.events.length,0);
      const detail=(await query('CEO',200,'?details=1')).body.events;
      assert.ok(detail.some(event=>event.flagged));
      assert.ok(detail.some(event=>event.latitude===schedule.latitude));
      for(const role of ['ADMIN','CEO','ACCOUNTING']) {
        const response=await fetch(new URL(module+'/export',origin),{headers:{cookie:cookies[role]}});
        assert.equal(response.status,200);
        assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0,2).toString(),'PK');
      }
      for(const role of ['TECHNICIAN','SUPERVISOR']) await query(role,403,'/export');

      const following = new Date(Date.parse(day)-86400000).toISOString().slice(0, 10);
      const prior = new Date(Date.parse(day)-2*86400000).toISOString().slice(0,10);
      const earlier = new Date(Date.parse(day)-3*86400000).toISOString().slice(0,10);
      const future = new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
      await db.execute('UPDATE AttendanceAssignment SET assignedAt=? WHERE locationId IN (?,?)', [earlier+' 00:00:00',site,other]);
      await send('CEO',200,'/locations',{...schedule,id:site,startMinute:1320,endMinute:360,breakMinutes:30});
      const correction={employeeId:tech.id,locationId:site,workDay:prior,category:'GPS unavailable',
        reason:'Approved site access, no GPS fix',requestedIn:prior+'T19:30:00.000Z',requestedOut:following+'T01:00:00.000Z'};
      await send('TECHNICIAN',403,'/corrections',{...correction,employeeId:admin.id});
      await send('SUPERVISOR',403,'/corrections',{...correction,employeeId:unassigned.id});
      const correctionId=(await send('SUPERVISOR',201,'/corrections',correction)).body.id;
      await send('SUPERVISOR',403,'/corrections',{id:correctionId,decision:'APPROVED',notes:'Verified'},'PATCH');
      await send('ACCOUNTING',403,'/corrections',{id:correctionId,decision:'APPROVED',notes:'Verified'},'PATCH');
      await send('ADMIN',200,'/corrections',{id:correctionId,decision:'APPROVED',notes:'Verified'},'PATCH');
      await send('CEO',409,'/corrections',{id:correctionId,decision:'APPROVED',notes:'Verified'},'PATCH');
      const historical=(await query('TECHNICIAN',200,'?from='+prior+'&to='+prior)).body.rows[0];
      assert.equal(historical.minutes,300);
      assert.equal(historical.lateMinutes,30);
      assert.equal(historical.status,'Early Departure');
      assert.equal(historical.verification,'Corrected');
      assert.equal(historical.overtimeMinutes,0);
      const visit2=randomUUID();
      await db.execute(`INSERT INTO AttendanceSession
        (id,employeeId,locationId,workDay,checkIn,checkOut,scheduledStart,scheduledEnd,breakMinutes,graceMinutes)
        VALUES (?,?,?,?,?,?,?,?,0,0)`,[visit2,tech.id,other,prior,following+' 01:30:00',following+' 02:30:00',
        prior+' 19:00:00',following+' 03:00:00']);
      const combined=(await query('TECHNICIAN',200,'?from='+prior+'&to='+prior)).body.rows[0];
      assert.equal(combined.visits.length,2);
      assert.equal(combined.minutes,360);
      const missingId=randomUUID();
      await db.execute(`INSERT INTO AttendanceSession
        (id,employeeId,locationId,workDay,checkIn,scheduledStart,scheduledEnd,breakMinutes,graceMinutes)
        VALUES (?,?,?,?,?,?,?,30,10)`,[missingId,admin.id,site,prior,prior+' 19:05:00',prior+' 19:00:00',following+' 03:00:00']);
      assert.equal((await query('ADMIN',200,'?employeeId='+admin.id+'&from='+prior+'&to='+prior)).body.rows[0].status,'Missing Check-Out');
      assert.equal((await query('TECHNICIAN',200,'?from='+earlier+'&to='+earlier)).body.rows[0].status,'Absent');
      const leaveId=randomUUID();
      await db.execute(`INSERT INTO LeaveRequest (id,employeeId,type,startDate,endDate,totalDays,status)
        VALUES (?,?,'ANNUAL',?,?,1,'APPROVED')`,[leaveId,tech.id,earlier,earlier]);
      assert.equal((await query('TECHNICIAN',200,'?from='+earlier+'&to='+earlier)).body.rows[0].status,'On Approved Leave');
      assert.equal((await query('TECHNICIAN',200,'?from='+future+'&to='+future)).body.rows[0].status,'Not Checked In');
    });

    await t.test('role updates, resets, deactivation, expiration and logout revoke sessions', async () => {
      await expect(200, '/api/accounts', { cookie: cookies.CEO });
      await expect(403, '/api/accounts', { method: 'PATCH', cookie: cookies.CEO,
        body: { employeeId: employees.CEO.id, role: 'TECHNICIAN', enabled: false } });
      const reset = password();
      await expect(200, '/api/accounts', { method: 'PATCH', cookie: cookies.CEO,
        body: { employeeId: tech.id, role: 'TECHNICIAN', enabled: true, password: reset } });
      await expect(401, '/api/employees', { cookie: cookies.TECHNICIAN });
      assert.equal((await login(tech)).status, 401);
      const temp = await login(tech, reset);
      assert.equal(temp.status, 200);
      assert.equal(temp.body.user.mustChangePassword, true);
      await expect(200, `/api/employees/${unassigned.id}`, { method: 'PATCH', cookie: cookies.ADMIN, body: { isActive: false } });
      await expect(401, '/api/employees', { cookie: cookies.UNASSIGNED });
      await expect(200, `/api/employees/${unassigned.id}`, { method: 'PATCH', cookie: cookies.ADMIN, body: { isActive: true } });
      await expect(401, '/api/employees', { cookie: cookies.UNASSIGNED });
      await db.execute("UPDATE AuthSession SET expiresAt = UTC_TIMESTAMP() WHERE employeeId = ?", [employees.CEO.id]);
      await expect(401, '/api/accounts', { cookie: cookies.CEO });
      const forged = cookies.ADMIN.replace(/.$/, char => char === 'A' ? 'B' : 'A');
      await expect(401, '/api/accounts', { cookie: forged });
      await expect(403, auth + '/logout', { method: 'POST', cookie: cookies.ADMIN, headers: { origin: 'https://other.example' } });
      await expect(200, auth + '/logout', { method: 'POST', cookie: cookies.ADMIN });
      await expect(401, '/api/accounts', { cookie: cookies.ADMIN });
    });

    await t.test('database operator recovery resets an existing administrator only', async () => {
      assert.notEqual(cli('recover-admin', tech).status, 0);
      const replacement = { ...admin, initial: password() };
      const recovered = cli('recover-admin', replacement);
      assert.equal(recovered.status, 0, recovered.stderr);
      assert.equal((await login(admin)).status, 401);
      const temporary = await login(admin, replacement.initial);
      assert.equal(temporary.status, 200);
      assert.equal(temporary.body.user.mustChangePassword, true);
    });

    await t.test('failed attempts are throttled across requests', async () => {
      const employee = employees.SUPERVISOR;
      let result;
      for (let i = 0; i < 9; i++) {
        result = await login(employee, password());
        if (result.status === 429) break;
        assert.equal(result.status, 401);
      }
      assert.equal(result.status, 429);
    });
  } finally {
    for (const table of ['AttendanceAudit','AttendanceEvent','AttendanceCorrection','AttendanceSession',
      'AttendanceAssignmentArchive','AttendanceScheduleRevision','AttendanceAssignment','AttendanceSchedule','AttendanceLocation']) {
      await db.query(`DELETE FROM ${table}`).catch(error=>{if(error.code!=='ER_NO_SUCH_TABLE')throw error;});
    }
    await db.query('DELETE FROM PerformanceReview WHERE employeeId IN (?)', [Object.values(employees).map(e => e.id)]).catch(() => {});
    for (const table of ['LeaveRequest', 'OvertimeLog', 'CustodyTransaction']) {
      await db.query(`DELETE FROM ${table} WHERE employeeId IN (?)`, [Object.values(employees).map(e => e.id)]);
    }
    await db.query('DELETE FROM Employee WHERE id IN (?)', [Object.values(employees).map(e => e.id)]);
    await db.query('DELETE FROM AuthThrottle').catch(() => {});
    await db.end();
  }
});
