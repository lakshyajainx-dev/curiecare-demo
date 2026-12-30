// Second sign-in step, several clinics, appointments, files, numbers over time, receipts and downloads.
import { randomBytes, randomUUID } from 'node:crypto';
import QR from 'qrcode';
import { html, raw, Stop, Invalid, form, field, problems, sha, token, checkPassword, cleanPhone, showPhone, today, addDays, day, when, isDate, isId, rupees, plural, text, limited, attempt, whatsapp } from './core.js';
import { allDue, FREQ } from './medicine.js';
import { newSecret, verify, uri, base32 } from './totp.js';
import { seal, unseal, sniff, MAX_FILE, CLINIC_ROOM, PERSON_ROOM, ALL_ROOM } from './files.js';
import { numberCard, collect } from './charts.js';
import { prescriptionBundle } from './fhir.js';

export const KINDS = { lab: 'Lab report', scan: 'Scan or X-ray', letter: 'Letter or discharge summary', other: 'Something else' };
const each = (v) => v === undefined ? [] : [].concat(v);

// ---------- Second sign-in step ----------
export function addSecondStep(app, k) {
  const { sys, narrow, act, signed } = k, days = (u) => u.member_id || u.staff || u.owner ? 1 : 30;
  const codePage = (c, step, next) => narrow(c, 'Enter your sign-in code', html`<p>Open your authenticator app and type the 6 digits for CurieCare.</p>${problems(c)}<form method="post" action="/login/code"><input type="hidden" name="step" value="${step}"><input type="hidden" name="next" value="${next ?? ''}">${field(c, 'code', 'Code', { required: true, attrs: 'inputmode="text" autocomplete="one-time-code" maxlength="14"', hint: 'Lost your phone? Type one of your backup codes.' })}<button>Sign in</button></form>`);
  /** Accepts an app code once, or a backup code once. */
  const passes = async (u, typed) => {
    const key = `second:${u.id}`; if (await limited(sys, key, 6)) throw new Stop('Too many wrong codes. Wait 15 minutes, then try again.', 429);
    const step = verify(unseal(Buffer.from(u.totp, 'base64'), `totp:${u.id}`), typed, u.totp_step);
    if (step && await sys.one('update users set totp_step=$2 where id=$1 and totp_step<$2 returning id', [u.id, step])) return true;
    const h = sha(`${u.id}:${String(typed ?? '').toUpperCase().replace(/[^A-Z2-7]/g, '')}`); if (await sys.one(`update users set backup_codes=backup_codes-$2::text where id=$1 and backup_codes ? $2::text returning id`, [u.id, h])) return true;
    await attempt(sys, key); return false;
  };
  k.askCode = async (c, u) => { const t = token(); await sys.q(`delete from signin_steps where expires_at<now()`); await sys.q(`insert into signin_steps(id,user_id,expires_at) values($1,$2,now()+interval '10 minutes')`, [sha(t), u.id]); return { page: codePage({ ...c, form: null }, t, c.body.next) }; };
  app.post('/login/code', form((c) => codePage(c, c.body.step, c.body.next), async (c) => {
    const s = await sys.one(`select s.id step_id, u.*, exists(select 1 from members where user_id=u.id) staff from signin_steps s join users u on u.id=s.user_id where s.id=$1 and s.expires_at>now()`, [sha(text(c.body.step, 100))]); if (!s?.totp) throw new Stop('That took too long. Sign in again.', 410);
    if (!(await passes(s, c.body.code))) throw new Invalid({ code: 'That code is not right. Wait for the next one and try again.' });
    await sys.q('delete from signin_steps where id=$1', [s.step_id]); await c.signIn(s.id, days(s)); return { to: k.safeNext(c.body.next) };
  }));

  const fresh = (id) => sys.one('select * from users where id=$1', [id]);
  const security = async (c) => {
    const u = await fresh(c.user.id); if (c.user.demo_id) throw new Stop('This is off for samples.');
    if (u.totp) return narrow(c, 'Sign-in code is on', html`<p>Signing in needs your password and a code from your phone. ${plural(u.backup_codes.length, 'backup code')} left.</p>${problems(c)}<details${c.form ? raw(' open') : ''}><summary>Turn it off or set up a new phone</summary><form method="post" action="/security/off">${field(c, 'password', 'Your password', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}${field(c, 'code', 'Code from your phone, or a backup code', { required: true, attrs: 'autocomplete="one-time-code"' })}<button class="danger">Turn off</button></form></details>`);
    let sealed = c.form?.values.sealed, secret; try { secret = sealed && unseal(Buffer.from(sealed, 'base64'), `enrol:${u.id}`); } catch { /* start again below */ } if (!secret) { secret = newSecret(); sealed = seal(secret, `enrol:${u.id}`).toString('base64'); }
    const link = uri(secret, u.login);
    return narrow(c, 'Add a sign-in code', html`${c.user.need_second && html`<p class="alert">Your clinic asks everyone to do this before going on.</p>`}<p>Even if someone learns your password, they cannot get in without your phone. Any free authenticator app works, such as Google Authenticator or the one in iPhone Passwords.</p>${problems(c)}
<ol class="plain"><li>Scan this in the app.<div class="qrbig">${raw(await QR.toString(link, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }))}</div><p>On this phone already? <a href="${link}">Open it in the app</a>, or type this key: <code>${base32(secret).match(/.{4}/g).join(' ')}</code></p></li><li>Type the 6 digits it shows.</li></ol><form method="post"><input type="hidden" name="sealed" value="${sealed}">${field(c, 'code', 'Code', { required: true, attrs: 'inputmode="numeric" autocomplete="one-time-code" maxlength="7"' })}${field(c, 'password', 'Your password', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}<button>Turn on</button></form>`);
  };
  app.get('/security', signed, security);
  const right = async (c, u) => { const key = `pw:${u.id}`; if (await limited(sys, key, 8)) throw new Stop('Too many attempts. Wait 15 minutes.', 429); if (!(await checkPassword(text(c.body.password, 200), u.pass))) { await attempt(sys, key); throw new Invalid({ password: 'That is not your password.' }); } };
  app.post('/security', signed, form(security, async (c) => {
    if (c.user.demo_id) throw new Stop('This is off for samples.'); const u = await fresh(c.user.id); if (u.totp) return { to: '/security' }; let secret; try { secret = unseal(Buffer.from(text(c.body.sealed, 400), 'base64'), `enrol:${u.id}`); } catch { throw new Stop('That page was too old. Open it again.'); }
    const step = verify(secret, c.body.code); if (!step) throw new Invalid({ code: 'That code does not match. Check your phone’s clock is set automatically, then try the newest code.' }); await right(c, u);
    const codes = Array.from({ length: 8 }, () => base32(randomBytes(7)).slice(0, 10)); await sys.q('update users set totp=$2, totp_step=$3, backup_codes=$4::jsonb where id=$1', [u.id, seal(secret, `totp:${u.id}`).toString('base64'), step, JSON.stringify(codes.map((x) => sha(`${u.id}:${x}`)))]);
    const m = c.user.member_id; await sys.q('delete from sessions where user_id=$1', [u.id]); await c.signIn(u.id, days(c.user), m); if (m) await k.audit(c, 'Turned on their sign-in code');
    return narrow({ ...c, form: null }, 'Save your backup codes', html`<p>Each works once, if you lose your phone. Print them or write them down. They are not shown again.</p><ul class="codes">${codes.map((x) => html`<li><code>${x.slice(0, 5)} ${x.slice(5)}</code></li>`)}</ul><p class="actions noprint"><button data-print class="quiet">Print</button><a class="btn" href="/">I have saved them</a></p>`);
  }));
  app.post('/security/off', signed, form(security, async (c) => { const u = await fresh(c.user.id); if (!u.totp) return { to: '/security' }; await right(c, u); if (!(await passes(u, c.body.code))) throw new Invalid({ code: 'That code is not right.' }); await sys.q(`update users set totp=null, backup_codes='[]' where id=$1`, [u.id]); if (c.user.member_id) await k.audit(c, 'Turned off their sign-in code'); return c.go('/security', 'Turned off. You can set it up again below.'); }));
  // Someone who lost both phone and backup codes: their clinic admin, or the owner for a clinic admin, clears it.
  app.post('/team/:id/second', k.admin, async (c) => { k.noDemo(c); const m = await k.mate(c); await sys.q(`update users set totp=null, backup_codes='[]' where id=$1`, [m.user_id]); await sys.q('delete from sessions where user_id=$1', [m.user_id]); await k.audit(c, 'Cleared a team member’s sign-in code'); return c.go('/team', 'Cleared. They sign in with their password and set up a new phone.'); });
}

export function addMore(app, k) {
  const { db, sys, page, narrow, act, own, mine, missing, audit, addVisit, noDemo, open, doctor, clinic, patient, signed } = k;
  const isDoc = (c) => c.user.role === 'doctor' && c.user.status === 'verified';

  // ---------- Several clinics, one login ----------
  const clinicsPage = async (c) => { const rows = await sys.q('select m.id, m.role, k.name, k.address from members m join clinics k on k.id=m.clinic_id where m.user_id=$1 and m.active order by k.name', [c.user.id]);
    return narrow(c, 'My clinics', html`<ul class="people">${rows.map((m) => html`<li><p><b>${m.name}</b><br><small>${m.role === 'desk' ? 'Front desk' : 'Doctor'}. ${m.address}</small></p>${m.id === c.user.member_id ? html`<small>You are here</small>` : act('/clinics/switch', 'Open', { cls: 'quiet small', fields: { member: m.id } })}</li>`)}</ul><p>To join a clinic someone else runs, open the invite link they send you while signed in here.</p>
${isDoc(c) && !c.user.demo_id && html`<h2>Add another clinic of your own</h2>${problems(c)}<form method="post" action="/clinics/add">${field(c, 'clinic', 'Clinic name', { required: true })}${field(c, 'address', 'Address', { type: 'textarea', required: true })}${field(c, 'phone', 'Clinic phone', { required: true, attrs: 'inputmode="tel"' })}<button>Add the clinic</button></form><p class="soft">Its patients and records stay completely separate from this clinic's.</p>`}`); };
  app.get('/clinics', clinic, clinicsPage);
  app.post('/clinics/switch', clinic, async (c) => { const m = isId(c.body.member) && await sys.one('select m.id, k.name from members m join clinics k on k.id=m.clinic_id where m.id=$1 and m.user_id=$2 and m.active', [c.body.member, c.user.id]); if (!m) missing(); await c.signOut(); await c.signIn(c.user.id, 1, m.id); return c.go('/', `You are now in ${m.name}.`); });
  app.post('/clinics/add', doctor, form(clinicsPage, async (c) => {
    noDemo(c); const name = text(c.body.clinic, 100), address = text(c.body.address, 300), phone = cleanPhone(c.body.phone), e = {}, u = c.user; if (!name) e.clinic = 'Enter the clinic name.'; if (address.length < 5) e.address = 'Enter the address. It prints on prescriptions.'; if (!phone) e.phone = 'Enter a valid phone number.'; if (Object.keys(e).length) throw new Invalid(e);
    if ((await sys.one('select count(*)::int n from members where user_id=$1 and admin', [u.id])).n >= 10) throw new Stop('That is the most clinics one login can run.');
    const id = await sys.tx(async (t) => { const kk = await t.one('insert into clinics(name,address,phone) values($1,$2,$3) returning id', [name, address, phone]), m = await t.one(`insert into members(clinic_id,user_id,role,admin,qualification,reg_no,council,status,status_at) values($1,$2,'doctor',true,$3,$4,$5,'verified',now()) returning id`, [kk.id, u.id, u.qualification, u.reg_no, u.council]); await t.q('insert into audit(clinic_id,who,what) values($1,$2,$3)', [kk.id, u.name, 'Set up the clinic']); return m.id; });
    await c.signOut(); await c.signIn(u.id, 1, id); return c.go('/', `${name} is ready.`);
  }));

  // ---------- Appointments ----------
  const askOnWhatsApp = (c, a) => a.phone && html`<a class="btn quiet small" target="_blank" rel="noopener" href="${whatsapp(a.phone, `Hello, this is ${c.user.clinic}. Your visit is booked for ${day(a.date)}${a.time && `, ${a.time}`}.${c.user.phone ? ` To change it, call ${showPhone(c.user.phone)}.` : ''}`)}">Tell them on WhatsApp</a>`;
  const slot = (name = 'time') => html`<label>Time<input type="time" name="${name}"></label>`;
  k.bookings = (c, from, to) => db.q(`select a.*, p.name, p.phone from appointments a join patients p on p.id=a.patient_id where a.clinic_id=$1 and a.status in ('asked','booked') and a.date between $2 and $3 order by a.date, a.time`, [c.user.clinic_id, from, to]);
  k.bookingItem = (c, a) => html`<li><p><a href="/patients/${a.patient_id}">${a.name}</a><br><small>${day(a.date)}${a.time && `, ${a.time}`}${a.reason && `. ${a.reason}`}</small></p><div class="actions">${a.status === 'asked' ? html`<form method="post" action="/appointments/${a.id}/booked" class="inline">${slot()}<button class="small">Book</button></form>` : html`${a.date === today() ? act(`/appointments/${a.id}/arrived`, 'Arrived', { cls: 'small' }) : askOnWhatsApp(c, a)}`}${act(`/appointments/${a.id}/cancelled`, a.status === 'asked' ? 'Decline' : 'Cancel', { cls: 'quiet small', ask: `${a.status === 'asked' ? 'Decline' : 'Cancel'} the visit for ${a.name}?` })}</div></li>`;
  const readSlot = (b) => { const d = text(b.date), t = text(b.time, 5); if (!isDate(d) || d < today() || d > addDays(today(), 365)) throw new Stop('Choose a date from today to a year ahead.'); if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Stop('Choose a time.'); return [d, t, text(b.reason, 120)]; };
  app.post('/patients/:id/book', open, async (c) => { const p = await own(c, 'patients', c.params.id), s = readSlot(c.body); await db.q(`insert into appointments(clinic_id,patient_id,date,time,reason,status) values($1,$2,$3,$4,$5,'booked')`, [c.user.clinic_id, p.id, ...s]); await audit(c, `Booked patient no. ${p.number} for ${day(s[0])}`); return c.go('/follow-ups', `${p.name} is booked for ${day(s[0])}${s[1] && `, ${s[1]}`}.`); });
  app.post('/appointments/:id/:status', signed, async (c) => {
    const { id, status } = c.params, a = isId(id) && await db.one('select * from appointments where id=$1', [id]); if (!a || !['asked', 'booked'].includes(a.status)) missing();
    if (!c.user.member_id) { if (status !== 'cancelled') missing(); await db.q(`update appointments set status='cancelled' where id=$1`, [a.id]); return c.go('/', 'Cancelled.'); }
    const s = open(c); if (s) return s; if (a.clinic_id !== c.user.clinic_id) missing();
    if (status === 'booked' && a.status === 'asked') { const [, t] = readSlot({ date: a.date, time: c.body.time }); await db.q(`update appointments set status='booked', time=$2 where id=$1`, [a.id, t]); return c.go('/follow-ups', 'Booked. It shows on the patient’s phone.'); }
    if (status === 'arrived' && a.status === 'booked') { const v = await db.tx(async (t) => { await t.q(`update appointments set status='arrived' where id=$1`, [a.id]); return addVisit(t, c, a.patient_id, a.reason); }); return c.go('/', `Added to the queue as token ${v.token}.`); }
    if (status !== 'cancelled') missing(); await db.q(`update appointments set status='cancelled' where id=$1`, [a.id]); return c.go('/follow-ups', 'Cancelled.');
  });
  app.post('/appointments', patient, async (c) => {
    const p = isId(c.body.patient) && await db.one('select t.id, t.clinic_id from patients t join people h on h.id=t.person_id where t.id=$1 and h.user_id=$2', [c.body.patient, c.user.id]); if (!p) missing(); const [d, , why] = readSlot({ ...c.body, time: '' });
    if ((await db.one(`select count(*)::int n from appointments where patient_id=$1 and status='asked' and date>=$2`, [p.id, today()])).n >= 3) throw new Stop('You already have three requests waiting. The clinic will answer those first.');
    await db.q(`insert into appointments(clinic_id,patient_id,date,reason,status) values($1,$2,$3,$4,'asked')`, [p.clinic_id, p.id, d, why]); return c.go('/', 'Sent. It is not booked until the clinic confirms.');
  });

  // ---------- Files and report values ----------
  k.fileList = (rows, { doc = true, mine = false } = {}) => html`<ul class="people">${rows.map((d) => html`<li><p>${doc ? html`<a href="/files/${d.id}" target="_blank">${d.title}</a>` : html`<b>${d.title}</b>`}<br><small>${KINDS[d.kind]}, ${day(d.date)}. ${d.clinic ?? `Added by ${d.added_by}`}</small></p>${(mine ? d.person_id : doc) && act(`/files/${d.id}/remove`, 'Remove', { cls: 'link', ask: `Remove “${d.title}”?` })}</li>`)}</ul>`;
  const FILES = 'id,clinic_id,patient_id,person_id,title,kind,date,mime,size,added_by,created_at';
  k.filesOf = (id) => db.q(`select ${FILES} from documents where patient_id=$1 and not removed order by date desc, created_at desc limit 100`, [id]);
  const fileFields = (c, label) => html`${field(c, 'title', 'What is it?', { required: true, hint: 'For example Blood test, or X-ray of the left knee.' })}<div class="grid">${field(c, 'kind', 'Kind', { options: Object.entries(KINDS) })}${field(c, 'date', 'Date on it', { type: 'date', value: today(), required: true, attrs: `max="${today()}"` })}</div><p class="field"><label for="f-file">${label}</label><input type="file" id="f-file" name="file" accept="application/pdf,image/jpeg,image/png" data-shrink>${c.form?.errors.file ? html`<span class="err">${c.form.errors.file}</span>` : html`<small>PDF or photo, up to 4 MB. Large photos are made smaller first.</small>`}</p>`;
  const readFile = async (c, need, e, where) => {
    const b = c.body, title = text(b.title, 100), f = b.file?.data?.length ? b.file.data : null, mime = f && sniff(f), date = text(b.date); if (!title) e.title = 'Give it a name.'; if (!isDate(date) || date > today() || date < '1950-01-01') e.date = 'Choose the date printed on it.';
    if (!f && need) e.file = 'Choose the file again.'; else if (f && !mime) e.file = 'Only PDF, JPG or PNG files can be added.'; else if (f?.length > MAX_FILE) e.file = 'That file is over 4 MB.'; if (Object.keys(e).length) throw new Invalid(e);
    if (f) { const u = await sys.one(`select coalesce(sum(size),0)::int total, coalesce(sum(size) filter (where clinic_id=$1),0)::int clinic, coalesce(sum(size) filter (where person_id in (select id from people where user_id=$2)),0)::int person from documents`, [where.clinic ?? null, c.user.id]), room = where.clinic ? CLINIC_ROOM : PERSON_ROOM;
      if (u.total + f.length > ALL_ROOM || (where.clinic ? u.clinic : u.person) + f.length > (c.user.demo_id ? 6_000_000 : room)) throw new Invalid({ file: 'The free storage is full. Keep this one on paper, or remove files you no longer need.' }); }
    return { id: randomUUID(), title, kind: b.kind in KINDS ? b.kind : 'other', date, mime, f };
  };
  const keep = (t, d, who, o) => t.q('insert into documents(id,clinic_id,patient_id,person_id,title,kind,date,mime,size,data,added_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', [d.id, o.clinic ?? null, o.patient ?? null, o.person ?? null, d.title, d.kind, d.date, d.mime, d.f.length, seal(d.f, `doc:${d.id}`), who]);
  const ROWS = 24;
  const newFile = async (c) => { const p = await own(c, 'patients', c.params.id), v = c.form?.values, g = (n) => each(v?.[n]), rows = Array.from({ length: ROWS }, (_, i) => ['r_test', 'r_value', 'r_unit', 'r_low', 'r_high'].map((n) => g(n)[i] ?? ''));
    return narrow(c, `Add a report for ${p.name}`, html`${problems(c)}<form method="post" enctype="multipart/form-data" id="report">${fileFields(c, 'File')}
<fieldset id="values"><legend>Numbers on it</legend><p>Optional. They are drawn as a line over time.</p><p class="actions" id="readbox" hidden><button type="button" class="quiet" id="readbtn">Read the numbers from the file</button></p><p id="readsay" role="status"></p>
<div class="rrow rhead" aria-hidden="true"><span>Test</span><span>Result</span><span>Unit</span><span>Range from</span><span>to</span></div>${rows.map((r, i) => html`<div class="rrow">${['r_test', 'r_value', 'r_unit', 'r_low', 'r_high'].map((n, j) => html`<input name="${n}" value="${r[j]}" aria-label="${['Test', 'Result', 'Unit', 'Range from', 'Range to'][j]}, line ${i + 1}" autocomplete="off" placeholder="${['Test', 'Result', 'Unit', 'Range from', 'Range to'][j]}" maxlength="${j ? 20 : 60}"${j && j !== 2 ? raw(' inputmode="decimal"') : ''}>`)}</div>`)}<button type="button" class="quiet" id="addrow" hidden>Add a line</button>${c.form?.errors.rows && html`<p class="err">${c.form.errors.rows}</p>`}
<label class="tick"><input type="checkbox" name="checked" value="1">I have checked every number and unit against the report</label>${c.form?.errors.checked && html`<p class="err">${c.form.errors.checked}</p>`}</fieldset><button>Save</button></form>`, { js: '/reader.js' }); };
  app.get('/patients/:id/files/new', open, newFile);
  app.post('/patients/:id/files/new', open, form(newFile, async (c) => {
    const p = await own(c, 'patients', c.params.id), b = c.body, g = (n) => each(b[n]), e = {}, vals = [], n = (s) => /^\d+(\.\d+)?$/.test(s) ? +s : NaN;
    g('r_test').slice(0, 60).forEach((_, i) => { const [t, v, u, lo, hi] = ['r_test', 'r_value', 'r_unit', 'r_low', 'r_high'].map((x) => text(g(x)[i], 60).replace(x === 'r_test' || x === 'r_unit' ? /$^/ : /[,\s]/g, '')); if (!t && !v) return; const low = lo ? n(lo) : null, high = hi ? n(hi) : null; if (!t || !Number.isFinite(n(v))) e.rows = `Line ${i + 1}: write the test and a number.`; else if (Number.isNaN(low) || Number.isNaN(high) || (low !== null && high !== null && low > high)) e.rows = `Line ${i + 1}: check the range.`; vals.push([t, n(v), u.slice(0, 20), low, high]); });
    if (vals.length && !b.checked) e.checked = 'Check the numbers, then tick.'; const d = await readFile(c, !vals.length, e, { clinic: c.user.clinic_id });
    await db.tx(async (t) => { if (d.f) await keep(t, d, c.user.name, { clinic: c.user.clinic_id, patient: p.id }); for (const v of vals) await t.q('insert into results(clinic_id,patient_id,document_id,date,test,value,unit,low,high,added_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [c.user.clinic_id, p.id, d.f ? d.id : null, d.date, ...v, c.user.name]); await audit(c, `Added “${d.title}”${vals.length ? ` with ${plural(vals.length, 'number')}` : ''} for patient no. ${p.number}`, t); });
    return c.go(isDoc(c) && vals.length ? `/patients/${p.id}/numbers` : `/patients/${p.id}`, 'Saved.');
  }));
  const send = (d, id) => ({ file: unseal(d.data, `doc:${id}`), type: d.mime, name: `${d.title.replace(/[^\w -]+/g, '').trim() || 'report'}.${d.mime.split('/')[1].replace('jpeg', 'jpg')}`, inline: true });
  app.get('/files/:id', signed, async (c) => {
    if (c.user.owner) missing(); const d = isId(c.params.id) && await db.one('select * from documents where id=$1 and not removed', [c.params.id]); if (!d) missing();
    if (c.user.member_id) { const s = doctor(c); if (s) return s; await k.looked(c, d.patient_id, `Opened “${d.title}”`); } return send(d, d.id);
  });
  app.get('/patients/:id/outside/:file', doctor, async (c) => { const p = await own(c, 'patients', c.params.id), d = isId(c.params.file) && await db.one('select * from outside_document($1,$2)', [p.id, c.params.file]); if (!d) missing(); return send(d, c.params.file); });
  app.post('/files/:id/remove', signed, async (c) => {
    const d = isId(c.params.id) && await db.one(`select ${FILES} from documents where id=$1 and not removed`, [c.params.id]); if (!d) missing();
    if (d.person_id && !c.user.member_id) { await sys.q('delete from documents where id=$1 and person_id in (select id from people where user_id=$2)', [d.id, c.user.id]); return c.go('/files', 'Deleted.'); }
    const s = doctor(c); if (s) return s; await db.q('update documents set removed=true where id=$1 and clinic_id=$2', [d.id, c.user.clinic_id]); await audit(c, `Removed “${d.title}” from view`); return c.go(`/patients/${d.patient_id}`, 'Removed from view. The clinic’s record of it is kept.');
  });
  const pick = async (c) => { const fam = await db.q('select * from people where user_id=$1 order by created_at', [c.user.id]); return [fam, fam.find((p) => p.id === c.q.person) ?? fam[0]]; };
  k.tabs = (path, fam, who) => fam.length > 1 && html`<div class="tabs" aria-label="Family">${fam.map((p) => html`<a href="${path}?person=${p.id}"${p.id === who.id ? raw(' aria-current="true"') : ''}>${p.name}</a>`)}</div>`;
  const myFiles = async (c) => {
    const [fam, who] = await pick(c); if (!who) return narrow(c, 'Reports', html`<p>Open the private link your clinic sent you first. Then your reports can be kept here.</p>`);
    const rows = await db.q(`select ${FILES.split(',').map((x) => `d.${x}`).join(',')}, k.name clinic from documents d left join patients t on t.id=d.patient_id left join clinics k on k.id=d.clinic_id where not d.removed and (d.person_id=$1 or t.person_id=$1) order by d.date desc, d.created_at desc`, [who.id]), nums = await k.series({ person: who.id });
    return narrow(c, `${who.name}'s reports`, html`${k.tabs('/files', fam, who)}${k.fileList(rows, { mine: true })}${!rows.length && html`<p>No reports yet. Ones your clinic adds will appear here by themselves.</p>`}
${nums.length > 0 && html`<h2>Numbers over time</h2><div class="numbers">${nums.map(numberCard)}</div><p class="soft">Copied from your visits and reports. A number outside the lab’s range is not a diagnosis. Ask your doctor what it means for you.</p>`}
<details${c.form ? raw(' open') : ''}><summary>Add a report yourself</summary>${problems(c)}<form method="post" action="/files" enctype="multipart/form-data">${field(c, 'person', 'Whose report', { value: who.id, options: fam.map((p) => [p.id, p.name]) })}${fileFields(c, 'File or photo')}<button>Save</button></form><p class="soft">Only you can see it, unless you share “everything” with a doctor.</p></details><p><a href="/my-data.json">Download all my data</a></p>`, { js: '/reader.js' });
  };
  app.get('/files', patient, myFiles);
  app.post('/files', patient, form(myFiles, async (c) => { const p = await mine(c, c.body.person), d = await readFile(c, true, {}, {}); await keep(db, d, c.user.name, { person: p.id }); return c.go(`/files?person=${p.id}`, 'Saved.'); }));

  // ---------- Numbers over time ----------
  k.series = async ({ id, person }) => {
    const [vis, rx, res] = await Promise.all([id ? db.q('select date, vitals from visits where patient_id=$1 order by date', [id]) : [], id ? db.q('select date, vitals from prescriptions where patient_id=$1 order by date, issued_at', [id]) : db.q('select r.date, r.vitals from prescriptions r join patients t on t.id=r.patient_id where t.person_id=$1 order by r.date, r.issued_at', [person]),
      id ? db.q('select * from results r where patient_id=$1 and not exists(select 1 from documents d where d.id=r.document_id and d.removed) order by date', [id]) : db.q('select r.* from results r join patients t on t.id=r.patient_id where t.person_id=$1 and not exists(select 1 from documents d where d.id=r.document_id and d.removed) order by r.date', [person])]);
    return collect([...vis, ...rx], res);
  };
  app.get('/patients/:id/numbers', doctor, async (c) => { const p = await own(c, 'patients', c.params.id), s = await k.series({ id: p.id }); await k.looked(c, p.id, 'Opened the numbers over time'); return page(c, `${p.name}: numbers`, html`<div class="wrap pad"><div class="head"><h1>${p.name}: numbers over time</h1><p class="actions"><a class="btn quiet" href="/patients/${p.id}">Back to the file</a><a class="btn" href="/patients/${p.id}/files/new">Add a report</a></p></div>${s.length ? html`<div class="numbers">${s.map(numberCard)}</div>` : html`<p>Vitals and report values will be drawn here.</p>`}</div>`); });

  /** What the record already says, gathered in one place. It repeats, it does not interpret. */
  k.glance = async (rx, id) => {
    const live = rx.filter((r) => r.status === 'issued'), { times, other } = allDue(live), meds = [...new Map([...times.flatMap(([, m]) => m), ...other].map((m) => [m.name, m])).values()], nums = (await k.series({ id })).slice(0, 8), tests = live[0]?.tests;
    if (!meds.length && !nums.length && !tests) return '';
    return html`<section class="glance"><h2>At a glance</h2><dl class="facts"><div><dt>Taking now</dt><dd>${meds.length ? meds.map((m) => `${m.name} (${FREQ[m.freq][0].toLowerCase()})`).join(', ') : 'Nothing current from this clinic'}</dd></div>${tests && html`<div><dt>Tests asked</dt><dd>${tests} <small>(${day(live[0].date)})</small></dd></div>`}${nums.length > 0 && html`<div><dt>Latest</dt><dd>${nums.map((s, i) => html`${i ? '; ' : ''}${s.name} ${s.points.at(-1).v.join('/')} ${s.unit}`)}. <a href="/patients/${id}/numbers">See over time</a></dd></div>`}</dl></section>`;
  };

  // ---------- Paper and downloads ----------
  app.get('/visits/:id/receipt', open, async (c) => { const v = await own(c, 'visits', c.params.id), p = await own(c, 'patients', v.patient_id), u = c.user; if (!v.paid) throw new Stop('Nothing has been paid for this visit yet.');
    return page(c, 'Receipt', html`<div class="wrap pad"><p class="actions noprint"><button data-print>Print or save as PDF</button><a class="btn quiet" href="/visits/${v.id}">Back</a></p><article class="rx a5"><div class="rxhead"><div><h2>${u.clinic}</h2><p>${u.address}${u.phone && html`<br>${showPhone(u.phone)}`}</p></div><div><p><b>Receipt</b><br>${day(v.date)}<br>No. ${v.date.replaceAll('-', '')}-${v.token}</p></div></div><p class="rxwho"><span>Received from <b>${p.name}</b></span><span>Patient no. ${p.number}</span></p><table><tbody><tr><td>Consultation</td><td>${rupees(v.fee)}</td></tr><tr><td><b>Paid by ${{ cash: 'cash', upi: 'UPI', card: 'card' }[v.mode] ?? 'cash'}</b></td><td><b>${rupees(v.paid)}</b></td></tr>${v.fee > v.paid && html`<tr><td>Still to pay</td><td>${rupees(v.fee - v.paid)}</td></tr>`}</tbody></table><div class="rxfoot"><p class="sign">For ${u.clinic}</p></div></article></div>`); });
  const rxFor = async (c) => { const r = isId(c.params.id) && !c.user.owner && await db.one('select r.*, p.born, p.phone, p.person_id from prescriptions r join patients p on p.id=r.patient_id where r.id=$1', [c.params.id]); if (!r) missing(); return r; };
  app.get('/rx/:id/fhir.json', signed, async (c) => { const r = await rxFor(c); return { file: JSON.stringify(prescriptionBundle(r, r, c.origin), null, 1), type: 'application/fhir+json', name: `prescription-${r.date}.json` }; });
  app.get('/rx/:id/reminders.ics', patient, async (c) => {
    const r = await rxFor(c), T = { Morning: '080000', Afternoon: '140000', Evening: '180000', Night: '210000' }, gone = Math.max(0, Math.round((Date.parse(today()) - Date.parse(r.date)) / 864e5)), slots = new Map(); if (r.status !== 'issued') throw new Stop('This prescription is no longer in use.');
    for (const m of r.meds) { const left = m.days - gone; if (!m.days || left <= 0) continue; for (const t of FREQ[m.freq][2]) { const key = `${t}|${left}`; slots.set(key, [...(slots.get(key) ?? []), `${m.name}, ${m.dose}`]); } } if (!slots.size) throw new Stop('No daily medicines are left on this prescription.');
    const safe = (s) => s.replace(/[\\;,]/g, (x) => `\\${x}`).replace(/\r?\n/g, ' '), fold = (l) => { const out = []; let line = ''; for (const ch of l) { if (Buffer.byteLength(line + ch) > 73) { out.push(line); line = ' '; } line += ch; } return [...out, line].join('\r\n'); }, stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, ''), from = addDays(r.date, gone).replaceAll('-', '');
    const ev = [...slots].flatMap(([key, meds], i) => { const [t, n] = key.split('|'); return ['BEGIN:VEVENT', `UID:${r.id}-${i}@curiecare`, `DTSTAMP:${stamp}`, `DTSTART:${from}T${T[t]}`, 'DURATION:PT10M', `RRULE:FREQ=DAILY;COUNT=${n}`, `SUMMARY:Medicine: ${safe(meds.join(' + '))}`, `DESCRIPTION:${safe('From your prescription. If your doctor changes it, delete this reminder.')}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Medicine', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT']; });
    return { file: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CurieCare//Reminders//EN', ...ev, 'END:VCALENDAR', ''].map(fold).join('\r\n'), type: 'text/calendar; charset=utf-8', name: 'medicine-reminders.ics' };
  });
  app.get('/my-data.json', patient, async (c) => { const u = c.user.id, q = (s) => db.q(s, [u]), mineF = 'patient_id in (select t.id from patients t join people h on h.id=t.person_id where h.user_id=$1)', out = { made: new Date().toISOString(), family: await q('select id,name,relation from people where user_id=$1'), records: await q('select t.id, k.name clinic, t.name, t.sex, t.born, t.phone, t.allergies, t.conditions from patients t join people h on h.id=t.person_id join clinics k on k.id=t.clinic_id where h.user_id=$1'), prescriptions: await q(`select date,head,vitals,complaints,diagnosis,codes,meds,tests,advice,follow_up,status from prescriptions where ${mineF} order by date`), numbers: await q(`select date,test,value,unit,low,high from results where ${mineF} order by date`), files: await q(`select d.id,d.title,d.kind,d.date from documents d where not d.removed and (d.${mineF} or d.person_id in (select id from people where user_id=$1)) order by d.date`), sharing: await q('select g.status, g.everything, g.created_at, g.expires_at, k.name clinic from grants g join clinics k on k.id=g.clinic_id join people h on h.id=g.person_id where h.user_id=$1'), looks: await q('select l.who, l.clinic, l.at from looks l join people h on h.id=l.person_id where h.user_id=$1') }; return { file: JSON.stringify(out, null, 1), type: 'application/json', name: `my-health-data-${today()}.json` }; });
}
