import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { start } from '../server.js';
import { sha, today, addDays } from '../src/core.js';
import { browser } from './browser.js';

process.env.SETUP_CODE_SHA256 = sha('test-setup-code'); const PW = 'three plain words'; let s, db, owner, A, B, desk, pat, patA, patB, rxA, rxB;
const link = (r, k) => r.text.match(new RegExp(`/${k}/[\\w-]+`))[0];
const clinic = async (n, login) => { const b = browser(s.port), r = await b.post('/clinic/new', { name: `Dr Test ${n}`, login, password: PW, qualification: 'MBBS', reg_no: `T-${n}`, council: 'Test Council', clinic: `Clinic ${n}`, address: '1 Test Street', phone: '9800000000', agree: '1' }); assert.equal(r.status, 303, r.text.slice(-900)); return b; };
const person = (o = {}) => ({ name: 'Asha Test', age: '34', unit: 'years', sex: 'Female', phone: '9811111111', guardian: '', asked: 'has', allergies: 'Penicillin', conditions: '', reason: 'Fever', consent: '1', ...o });
const med = (n, o = {}) => ({ name: n, dose: '1 tablet', freq: '1-0-1', food: 'after', days: '5', note: '', ...o });
const rx = (meds, o = {}) => [...Object.entries({ id: randomUUID(), bp: '120/80', weight: '58', complaints: 'c', diagnosis: 'SECRETDX', tests: 'CBC', advice: 'rest', follow_up: '', template: '', ...o }), ...meds.flatMap((m) => Object.entries(m).map(([k, v]) => [`m_${k}`, v]))];
const pid = async (k, n = 'Asha Test') => (await db.one('select p.id from patients p join clinics c on c.id=p.clinic_id where c.name=$1 and p.name=$2', [k, n])).id;
const member = async (login) => (await db.one('select m.id from members m join users u on u.id=m.user_id where u.login=$1', [login])).id;
before(async () => {
  s = await start(0, 'memory://'); db = s.db; owner = browser(s.port); assert.equal((await owner.post('/start', { code: 'test-setup-code', name: 'Owner', login: 'owner@example.org', password: PW })).status, 303);
  A = await clinic('A', '9000000001'); B = await clinic('B', '9000000002');
});
after(async () => { s.server.close(); s.server.closeAllConnections(); await db.close(); });

test('an unverified doctor cannot touch real patients; only the owner can verify', async () => {
  assert.match((await A.get('/')).text, /checking your registration/); for (const p of ['/patients', '/patients/new', '/follow-ups', '/money']) assert.equal((await A.get(p)).status, 403, p); assert.equal((await A.post('/patients/new', person())).status, 403);
  const id = await member('919000000001'); assert.equal((await A.post(`/owner/${id}/verified`)).status, 404); assert.equal((await A.get('/owner')).status, 404); assert.match((await owner.get('/owner')).text, /Dr Test A/);
  await owner.post(`/owner/${id}/verified`); await owner.post(`/owner/${await member('919000000002')}/verified`); assert.equal((await A.get('/patients')).status, 200);
});
test('the owner has no way into patient pages', async () => { for (const p of ['/patients', '/money', '/export.json', '/share', '/access', '/family']) assert.equal((await owner.get(p)).status, 403, p); });
test('add a patient, take vitals and fee, prescribe', async () => {
  assert.equal((await A.post('/patients/new', person({ consent: '' }))).status, 422); assert.equal((await A.post('/patients/new', person({ queue: '1' }))).status, 303); assert.match((await A.post('/patients/new', person())).text, /already has this phone number/);
  patA = await pid('Clinic A'); const v = await db.one('select * from visits where patient_id=$1', [patA]); assert.equal(v.token, 1);
  assert.match((await A.post(`/visits/${v.id}`, { bp: '80/120', temp: '400', fee: '300', paid: '300', mode: 'upi', status: 'waiting' })).text, /Write it like 120\/80/); assert.equal((await A.post(`/visits/${v.id}`, { bp: '120/80', fee: '300', paid: '300', mode: 'upi', status: 'waiting' })).status, 303); assert.match((await A.get('/money')).text, /₹300 received/);
  assert.equal((await A.get(`/write/${patA}`)).status, 200);
  const body = rx([med('Amoxicillin 500 mg')]), w = await A.post(`/write/${patA}`, body); assert.equal(w.status, 422); assert.match(w.text, /allergy recorded to this family/); assert.equal((await db.one('select count(*)::int n from prescriptions')).n, 0);
  const seen = w.text.match(/name="seen" value="(\w+)"/)[1]; assert.equal((await A.post(`/write/${patA}`, [...rx([med('Cefixime 200 mg')]), ['confirm', '1'], ['seen', seen]])).status, 422, 'a tick for one warning does not cover another');
  const ok = await A.post(`/write/${patA}`, rx([med('Paracetamol 650 mg')], { follow_up: addDays(today(), 3), template: 'Fever' })); assert.equal(ok.status, 303, ok.text.slice(-500)); rxA = ok.to.match(/rx\/([\w-]+)/)[1];
  const t = (await A.get(`/rx/${rxA}`)).text; assert.match(t, /Reg. no. T-A/); assert.match(t, /सुबह और रात/); assert.match(t, /<svg/); assert.equal((await db.one('select status from visits where id=$1', [v.id])).status, 'done'); assert.match((await A.get(`/write/${patA}`)).text, />Fever</); assert.match((await A.get('/follow-ups')).text, /Asha Test/);
});
test('an incomplete medicine line is refused and kept on screen', async () => { const r = await A.post(`/write/${patA}`, rx([med('Cetirizine 10 mg', { days: '' })])); assert.equal(r.status, 422); assert.match(r.text, /for how many days/); assert.match(r.text, /value="Cetirizine 10 mg"/); });
test('an issued prescription cannot be changed, even in the database', async () => {
  await assert.rejects(db.q(`update prescriptions set diagnosis='x' where id=$1`, [rxA]), /cannot be changed/); await assert.rejects(db.q(`update prescriptions set meds='[]'::jsonb where id=$1`, [rxA]), /cannot be changed/);
  const r = await A.post(`/write/${patA}`, rx([med('Paracetamol 500 mg')], { replaces: rxA })); assert.equal(r.status, 303); const old = rxA; rxA = r.to.match(/rx\/([\w-]+)/)[1]; assert.equal((await db.one('select status from prescriptions where id=$1', [old])).status, 'replaced');
  assert.match((await A.get(`/rx/${old}`)).text, /Do not use/); const code = (await db.one('select code from prescriptions where id=$1', [old])).code; assert.match((await browser(s.port).get(`/v/${code}`)).text, /Do not dispense/);
});
test('the public check shows initials, not the name or illness', async () => { const code = (await db.one('select code from prescriptions where id=$1', [rxA])).code, t = (await browser(s.port).get(`/v/${code}`)).text; assert.match(t, /genuine/); assert.match(t, /A\. T\./); assert.ok(!t.includes('Asha')); assert.ok(!t.includes('SECRETDX')); assert.equal((await browser(s.port).get('/v/NOPE')).status, 404); });
test('one clinic can never open another clinic\'s records', async () => {
  await B.post('/patients/new', person()); patB = await pid('Clinic B'); const v = await db.one('select id from visits where patient_id=$1', [patA]);
  for (const p of [`/patients/${patA}`, `/patients/${patA}/edit`, `/write/${patA}`, `/rx/${rxA}`, `/visits/${v.id}`, `/patients/${patA}/outside`]) assert.equal((await B.get(p)).status, 404, p);
  for (const p of [`/patients/${patA}/send`, `/patients/${patA}/queue`, `/patients/${patA}/ask`, `/patients/${patA}/archive`, `/rx/${rxA}/cancel`, `/rx/${rxA}/send`, `/patients/${patA}/code`]) assert.equal((await B.post(p, { reason: 'x', code: 'x' })).status, 404, p);
  assert.equal((await B.post(`/write/${patB}`, rx([med('Zinc 20 mg')], { replaces: rxA }))).status, 400, 'cannot replace across clinics'); assert.equal((await db.one('select status from prescriptions where id=$1', [rxA])).status, 'issued');
  assert.ok(!(await B.get('/export.json')).text.includes('Clinic A')); const r = await B.post(`/write/${patB}`, rx([med('Cetirizine 10 mg')])); assert.equal(r.status, 303); rxB = r.to.match(/rx\/([\w-]+)/)[1];
});
test('front desk can run the queue but not prescribe or manage', async () => {
  desk = browser(s.port); const url = link(await A.post('/team/invite', { role: 'desk' }), 'join'); assert.equal((await desk.post(url, { name: 'Desk Person', login: 'desk@example.org', password: PW })).status, 303); assert.equal((await browser(s.port).get(url)).status, 410);
  for (const p of ['/', '/patients', `/patients/${patA}`, `/rx/${rxA}`, '/money']) assert.equal((await desk.get(p)).status, 200, p); for (const p of [`/write/${patA}`, '/team', '/settings', '/export.json', '/history', `/patients/${patA}/outside`]) assert.equal((await desk.get(p)).status, 403, p); assert.equal((await desk.post(`/rx/${rxA}/cancel`, { reason: 'x' })).status, 403); assert.ok(!(await desk.get(`/patients/${patA}`)).text.includes('SECRETDX'));
});
test('private link: needs the first name, stops guessing, joins only that record', async () => {
  const url = link(await A.post(`/rx/${rxA}/send`), 'p'), b = browser(s.port); assert.ok(!(await b.get(url)).text.includes('Asha')); assert.equal((await b.post(url, { who: 'Ravi' })).status, 422); assert.match((await b.post(url, { who: 'asha' })).text, /Paracetamol 500 mg/);
  assert.equal((await b.post(`${url}/keep`, { who: 'Ravi', name: 'X', login: '9777777777', password: PW, agree: '1' })).status, 422); assert.equal((await b.post(`${url}/keep`, { who: 'asha', name: 'Asha Test', login: '9777777777', password: PW, relation: 'Me' })).status, 422, 'consent needed');
  assert.equal((await b.post(`${url}/keep`, { who: 'asha', name: 'Asha Test', login: '9777777777', password: PW, relation: 'Me', agree: '1' })).status, 303); pat = b; assert.equal((await browser(s.port).get(url)).status, 410);
  assert.match((await pat.get('/')).text, /Paracetamol 500 mg/); assert.equal((await pat.get(`/rx/${rxA}`)).status, 200); assert.equal((await pat.get(`/rx/${rxB}`)).status, 404, 'same phone and name at another clinic is NOT joined by itself');
  for (const p of ['/patients', '/export.json', `/write/${patA}`]) assert.equal((await pat.get(p)).status, 403, p);
  const u2 = link(await A.post(`/patients/${patA}/send`), 'p'), g = browser(s.port); for (let i = 0; i < 6; i += 1) await g.post(u2, { who: `n${i}` }); assert.equal((await g.post(u2, { who: 'asha' })).status, 429);
});
test('other clinics see nothing until the patient shares, and only what was chosen', async () => {
  assert.equal((await B.get(`/patients/${patB}/outside`)).status, 403); assert.equal((await B.post(`/patients/${patB}/ask`)).status, 400, 'cannot ask someone who has not joined');
  const fam = (await pat.get('/share')).text.match(/option value="([0-9a-f-]{36})"/)[1], mk = async (o) => (await pat.post('/share', { person: fam, days: '7', everything: '', ...o })).text.match(/class="big">(\w{4}) (\w{4})</).slice(1).join('');
  let code = await mk(); assert.match((await B.post(`/patients/${patB}/code`, { code: 'AAAABBBB' })).text, /not right/); await B.post('/patients/new', person({ name: 'Ravi Other', phone: '9822222222' })); assert.match((await B.post(`/patients/${await pid('Clinic B', 'Ravi Other')}/code`, { code })).text, /different first name/);
  assert.equal((await B.post(`/patients/${patB}/code`, { code: code.toLowerCase() })).status, 303); let t = (await B.get(`/patients/${patB}/outside`)).text; assert.match(t, /Paracetamol 500 mg/); assert.ok(!t.includes('SECRETDX'), 'diagnosis stays hidden'); assert.match(t, /Another clinic recorded: Penicillin/); assert.match((await B.post(`/patients/${patB}/code`, { code })).text, /not right/, 'works once');
  assert.match((await pat.get('/access')).text, /Dr Test B/); const g = await db.one(`select id from grants where status='active'`); assert.equal((await owner.post(`/access/${g.id}/end`)).status, 403);
  await db.q(`update grants set expires_at=now()-interval '1 second' where id=$1`, [g.id]); assert.equal((await B.get(`/patients/${patB}/outside`)).status, 403, 'time ran out');
  code = await mk({ everything: '1' }); await B.post(`/patients/${patB}/code`, { code }); assert.match((await B.get(`/patients/${patB}/outside`)).text, /SECRETDX/); const g2 = await db.one(`select id from grants where status='active' and expires_at>now()`); assert.equal((await pat.post(`/access/${g2.id}/end`)).status, 303); assert.equal((await B.get(`/patients/${patB}/outside`)).status, 403, 'stopped by the patient');
});
test('asking on the phone, and leaving a clinic, end sharing properly', async () => {
  const url = link(await B.post(`/patients/${patB}/send`), 'p'), me = (await pat.get('/share')).text.match(/option value="([0-9a-f-]{36})"/)[1]; assert.equal((await pat.post(`${url}/keep`, { who: 'asha', person: me, agree: '1' })).status, 303); assert.equal((await pat.get(`/rx/${rxB}`)).status, 200);
  await B.post(`/patients/${patB}/ask`); assert.match((await pat.get('/')).text, /Dr Test B asks/); const g = await db.one(`select id from grants where status='asked'`); assert.equal((await B.get(`/patients/${patB}/outside`)).status, 403); await pat.post(`/access/${g.id}/allow`, { days: '7' }); assert.equal((await B.get(`/patients/${patB}/outside`)).status, 200);
  await pat.post(`/clinics/${patB}/leave`); assert.equal((await B.get(`/patients/${patB}/outside`)).status, 403); assert.equal((await pat.get(`/rx/${rxB}`)).status, 404);
});
test('withdrawing a doctor stops prescribing at once; removed staff are signed out', async () => {
  await owner.post(`/owner/${await member('919000000002')}/refused`, { note: 'test' }); assert.equal((await B.get(`/write/${patB}`)).status, 403); assert.equal((await B.get('/patients')).status, 403);
  await A.post(`/team/${await member('desk@example.org')}/active`); assert.match((await desk.get('/patients')).to, /login/); assert.equal((await browser(s.port).post('/login', { login: 'desk@example.org', password: PW })).status, 422);
});
test('samples stay apart from real clinics', async () => {
  const d = browser(s.port), p = browser(s.port); await d.post('/sample', { as: 'doctor' }); await p.post('/sample', { as: 'patient' });
  for (const u of ['/', '/patients', '/follow-ups', '/money', '/more', '/templates', '/team', '/settings', '/history']) assert.equal((await d.get(u)).status, 200, u); for (const u of ['/', '/share', '/access', '/family']) assert.equal((await p.get(u)).status, 200, u);
  assert.equal((await d.get(`/patients/${patA}`)).status, 404); assert.equal((await d.post('/team/invite', { role: 'desk' })).status, 400); assert.ok(!(await owner.get('/owner')).text.includes('Kavita'));
  const fam = (await p.get('/share')).text.match(/option value="([0-9a-f-]{36})"/)[1], code = (await p.post('/share', { person: fam, days: '7' })).text.match(/class="big">(\w{4}) (\w{4})</).slice(1).join(''); assert.match((await A.post(`/patients/${patA}/code`, { code })).text, /not right/);
  await d.post('/sample/switch'); assert.match((await d.get('/')).text, /medicines today/); assert.equal((await A.post('/sample/switch')).status, 404);
});
test('other sites cannot send changes; signed-out visitors are sent to sign in', async () => { assert.equal((await A.post('/logout', {}, { origin: 'https://evil.example' })).status, 403); for (const p of ['/patients', `/rx/${rxA}`, '/share', '/owner', '/export.json']) assert.match((await browser(s.port).get(p)).to, /^\/login/); });
test('deleting a patient account keeps the clinic\'s own record; owner recovery needs the code', async () => {
  assert.equal((await pat.post('/account/delete')).status, 303); assert.equal((await A.get(`/rx/${rxA}`)).status, 200); assert.equal((await db.one(`select count(*)::int n from users where login='919777777777'`)).n, 0);
  const b = browser(s.port); assert.equal((await b.post('/recover', { code: 'no', login: 'owner@example.org', password: PW })).status, 422); assert.equal((await b.post('/recover', { code: 'test-setup-code', login: '9000000001', password: PW })).status, 422, 'cannot take a doctor account'); assert.equal((await b.post('/recover', { code: 'test-setup-code', login: 'owner@example.org', password: PW })).status, 303);
});
test('samples are really deleted after a day, and nothing else is', async () => {
  const before = (await db.one('select count(*)::int n from clinics where demo_id is null')).n; await db.q(`update clinics set created_at=now()-interval '25 hours'`); await db.q(`update users set created_at=now()-interval '25 hours'`); await browser(s.port).get('/');
  assert.equal((await db.one('select count(*)::int n from clinics')).n, before); assert.equal((await db.one('select count(*)::int n from users where demo_id is not null')).n, 0); assert.ok(before >= 2);
});
