import {
  DURATIONS, FOOD, SCOPES, activeGrant, allergyClash, approve, checkDraft, doctorView, expire, issue,
  latestGrant, pendingGrant, refuse, requestAccess, revoke, seed, units,
} from './logic.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const date = (t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const time = (t) => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const left = (t) => {
  const s = Math.max(0, Math.ceil((t - Date.now()) / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
};

const KEY = 'curiecare-demo.v1';
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s?.patients && s.grants && s.log) return s;
  } catch { /* start fresh */ }
  return seed(Date.now());
}
let state = load();
let who = 'asha';
let side = 'clinic';

const blankMed = () => ({ name: '', strength: '', dose: [1, 0, 1], days: 3, food: 'after' });
const drafts = {};
const draftOf = (id) => (drafts[id] ??= { diagnosis: latestGrant(state, id)?.reason ?? '', meds: [blankMed()], advice: '', override: '' });

/** Runs one rule, then saves and redraws. Returns an error message, or nothing. */
function run(rule) {
  try { state = rule(); } catch (err) { return err.message; }
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* the demo still works for this visit */ }
  draw();
  return undefined;
}

// ---- Doctor ------------------------------------------------------------------------------
const lock = '<svg viewBox="0 0 34 40" aria-hidden="true"><path d="M9 18v-6a8 8 0 0 1 16 0v6" fill="none" stroke="#003d4d" stroke-width="4"/><rect x="2" y="17" width="30" height="22" rx="6" fill="#003d4d"/><circle cx="17" cy="27" r="3.4" fill="#5ec9b5"/></svg>';
const medLine = (m) => `${esc(m.name)} ${esc(m.strength)}`;

function drawClinic() {
  $('patients').innerHTML = state.patients.map((p) => `<button type="button" data-who="${p.id}" aria-pressed="${p.id === who}">${esc(p.name)}</button>`).join('');
  const v = doctorView(state, who, Date.now());
  const waiting = pendingGrant(state, who);
  const last = latestGrant(state, who)?.status;
  const head = `<div class="top"><h2>${esc(v.name)}, ${v.age} ${v.sex}</h2>${v.open ? `<p class="clock">Access ends in <span data-until="${v.expiresAt}">${left(v.expiresAt)}</span></p>` : ''}</div>`;
  $('record').className = v.open ? 'open' : '';

  if (v.open) {
    const shown = (list, none) => (list === null ? '<span class="muted">Not shared by the patient</span>' : esc(list.join(', ') || none));
    $('record').innerHTML = `${head}<dl><dt>Allergies</dt><dd>${shown(v.allergies, 'None recorded')}</dd><dt>Conditions</dt><dd>${shown(v.conditions, 'None recorded')}</dd></dl>
      ${v.historyShared || v.prescriptions.length ? '' : '<p class="past muted">Past prescriptions are not shared.</p>'}
      ${v.prescriptions.map((r) => `<div class="past"><h3>${esc(r.diagnosis)}</h3><p>${r.meds.map(medLine).join(', ') || 'Advice only'}</p><p class="muted">${date(r.at)}, ${esc(r.clinic)}</p></div>`).join('')}`;
  } else if (waiting) {
    $('record').innerHTML = `${head}<div class="lock">${lock}<p>Waiting for ${esc(v.first)} to answer. You asked about: ${esc(waiting.reason)}.</p></div>`;
  } else {
    const why = { refused: `${v.first} refused the last request. `, ended: `${v.first} ended your access. `, expired: 'Your access ran out. ' }[last] ?? '';
    $('record').innerHTML = `${head}<div class="lock">${lock}<p>${esc(why)}These records are closed to you.</p></div>
      <form class="ask" id="askform"><p class="field"><label for="why">Why do you need them?</label><input id="why" maxlength="120" placeholder="Follow-up visit"></p><button type="submit">Ask ${esc(v.first)}</button></form><p class="bad" id="askerror" role="alert"></p>`;
  }

  $('rx').hidden = !v.open;
  $('hint').textContent = v.open
    ? `${v.first} let you in. Write a prescription, or end the access from the phone and watch the record close.`
    : waiting ? `Your request is on ${v.first}'s phone. Choose what to share and for how long, then allow it.`
      : `You can see who ${v.first} is and nothing else until ${v.first} says yes.`;
}

/** Fills the form from the draft. Called when the patient changes or a medicine is added, never while typing. */
function drawForm() {
  const d = draftOf(who);
  $('dx').value = d.diagnosis; $('advice').value = d.advice; $('override').value = d.override;
  $('meds').innerHTML = d.meds.map((m, i) => `<fieldset class="med" data-i="${i}"><legend>Medicine ${i + 1}</legend>${d.meds.length > 1 ? `<button type="button" class="rm" aria-label="Remove medicine ${i + 1}">Remove</button>` : ''}
    <div class="grid"><p class="field"><label for="m${i}n">Name</label><input id="m${i}n" data-k="name" list="medlist" maxlength="60" value="${esc(m.name)}"></p>
    <p class="field"><label for="m${i}s">Strength</label><input id="m${i}s" data-k="strength" maxlength="30" placeholder="500 mg" value="${esc(m.strength)}"></p></div>
    <div class="grid dose">${['Morning', 'Noon', 'Night'].map((t, j) => `<p class="field"><label for="m${i}d${j}">${t}</label><select id="m${i}d${j}" data-dose="${j}">${[0, 1, 2].map((n) => `<option${m.dose[j] === n ? ' selected' : ''}>${n}</option>`).join('')}</select></p>`).join('')}
    <p class="field"><label for="m${i}y">Days</label><input id="m${i}y" data-k="days" inputmode="numeric" maxlength="3" value="${Number.isNaN(m.days) ? '' : m.days}"></p>
    <p class="field f-food"><label for="m${i}f">With food</label><select id="m${i}f" data-k="food">${Object.entries(FOOD).map(([k, t]) => `<option value="${k}"${m.food === k ? ' selected' : ''}>${t}</option>`).join('')}</select></p></div></fieldset>`).join('');
  $('rxerror').textContent = '';
  drawClash();
}
function drawClash() {
  const v = doctorView(state, who, Date.now());
  const hits = draftOf(who).meds.map((m) => [m.name.trim(), allergyClash(m.name, v.allergies)]).filter(([, a]) => a);
  $('clash').hidden = !hits.length;
  $('clashtext').textContent = hits.map(([n, a]) => `${n} may clash with the recorded ${a} allergy.`).join(' ');
}

$('patients').addEventListener('click', (e) => {
  const id = e.target.dataset.who;
  if (!id) return;
  who = id;
  draw(); drawForm();
  $('patients').querySelector(`[data-who=${id}]`).focus();
});
$('record').addEventListener('submit', (e) => {
  e.preventDefault();
  const reason = $('why').value;
  const problem = run(() => requestAccess(state, who, reason, Date.now()));
  if (problem) { $('askerror').textContent = problem; $('why').focus(); return; }
  if (!draftOf(who).diagnosis) draftOf(who).diagnosis = reason.trim();
  drawForm();
});
$('rx').addEventListener('input', (e) => {
  const d = draftOf(who), t = e.target;
  const box = t.closest('.med');
  if (t.id === 'dx') d.diagnosis = t.value;
  else if (t.id === 'advice') d.advice = t.value;
  else if (t.id === 'override') d.override = t.value;
  else if (box) {
    const m = d.meds[box.dataset.i];
    if (t.dataset.dose) m.dose[t.dataset.dose] = Number(t.value);
    else if (t.dataset.k === 'days') m.days = /^\d+$/.test(t.value.trim()) ? Number(t.value) : NaN;
    else m[t.dataset.k] = t.value;
    drawClash();
  }
});
$('meds').addEventListener('click', (e) => {
  if (!e.target.matches('.rm')) return;
  draftOf(who).meds.splice(e.target.closest('.med').dataset.i, 1);
  drawForm();
  $('addmed').focus();
});
$('addmed').onclick = () => {
  const { meds } = draftOf(who);
  meds.push(blankMed());
  drawForm();
  $(`m${meds.length - 1}n`).focus();
};
$('rx').addEventListener('submit', (e) => {
  e.preventDefault();
  const d = draftOf(who);
  const { problems } = checkDraft(d);
  if (problems.length) { $('rxerror').textContent = problems.join(' '); return; }
  const problem = run(() => issue(state, who, d, Date.now()).state);
  if (problem) { $('rxerror').textContent = problem; return; }
  delete drafts[who];
  drawForm();
  $('dx').value = draftOf(who).diagnosis = '';
  $('hint').textContent = `Sent. The prescription is on ${doctorView(state, who, Date.now()).first}'s phone.`;
});

// ---- Patient's phone ---------------------------------------------------------------------
function drawPhone() {
  const p = state.patients.find((x) => x.id === who);
  const req = pendingGrant(state, who);
  const live = activeGrant(state, who, Date.now());
  const mine = state.prescriptions.filter((r) => r.patientId === who).sort((a, b) => b.at - a.at);
  const log = state.log.filter((l) => l.patientId === who).slice(0, 12);
  $('screen').innerHTML = `<div class="hello"><p>Hello, ${esc(p.first)}</p><img src="/icon.svg" alt="" width="34" height="34"></div>
    ${req ? `<form class="card req" id="reqform"><h3>Dr. Kavya Rao wants to see your records</h3><p>Reason: ${esc(req.reason)}</p>
      <fieldset><legend>Share</legend>${Object.entries(SCOPES).map(([k, t]) => `<label class="tick"><input type="checkbox" name="scope" value="${k}" id="s-${k}" checked> ${t}</label>`).join('')}</fieldset>
      <p class="field"><label for="mins">For how long</label><select id="mins">${Object.entries(DURATIONS).map(([k, t]) => `<option value="${k}"${k === '15' ? ' selected' : ''}>${t}</option>`).join('')}</select></p>
      <p class="actions"><button type="submit">Allow</button><button type="button" class="quiet" id="no">Refuse</button></p></form>` : ''}
    ${live ? `<div class="card live"><h3>Dr. Kavya Rao can see your records</h3><p class="clock" data-until="${live.expiresAt}">${left(live.expiresAt)}</p><p>Sharing: ${live.scopes.map((k) => SCOPES[k].toLowerCase()).join(', ') || 'nothing from your history'}</p><button type="button" id="end">End access now</button></div>` : ''}
    ${req || live ? '' : '<div class="card"><h3>Your records are private</h3><p class="muted">No doctor can see them right now.</p></div>'}
    <h2>Prescriptions</h2>${mine.map((r) => `<button type="button" class="card rxcard" data-rx="${r.id}"><b>${esc(r.diagnosis)}</b><span>${date(r.at)}, ${esc(r.doctor)}</span></button>`).join('')}
    <h2>Who looked, and when</h2>${log.length ? `<ul class="log">${log.map((l) => `<li>${esc(l.text)}<small>${time(l.at)}</small></li>`).join('')}</ul>` : '<p class="muted">Nobody has asked yet.</p>'}`;
}
$('screen').addEventListener('submit', (e) => {
  e.preventDefault();
  const scopes = [...$('screen').querySelectorAll('[name=scope]:checked')].map((c) => c.value);
  const minutes = Number($('mins').value);
  run(() => approve(state, who, { minutes, scopes }, Date.now()));
  drawForm();
  $('screen').focus();
});
$('screen').addEventListener('click', (e) => {
  if (e.target.id === 'no') { run(() => refuse(state, who, Date.now())); $('screen').focus(); }
  if (e.target.id === 'end') { run(() => revoke(state, who, Date.now())); $('screen').focus(); }
  const id = e.target.closest('[data-rx]')?.dataset.rx;
  if (id) openSheet(state.prescriptions.find((r) => r.id === id));
});

function openSheet(r) {
  const p = state.patients.find((x) => x.id === r.patientId);
  const when = (m) => ['morning', 'noon', 'night'].map((t, i) => (m.dose[i] ? `${m.dose[i]} ${t === 'morning' ? 'in the morning' : `at ${t}`}` : '')).filter(Boolean).join(', ');
  $('paper').innerHTML = `<div class="top"><div><h2>${esc(r.clinic)}</h2><p>${esc(r.doctor)}</p></div><p>${date(r.at)}</p></div>
    <p class="stamp">Sample only. Not a valid prescription.</p>
    <p><b>${esc(p.name)}</b>, ${p.age} ${p.sex}<br>${esc(r.diagnosis)}</p>
    ${r.meds.length ? `<ol>${r.meds.map((m) => `<li><b>${medLine(m)}</b><span>${when(m)}. ${FOOD[m.food]}. ${m.days} ${m.days === 1 ? 'day' : 'days'}, ${units(m)} in total.</span></li>`).join('')}</ol>` : ''}
    ${r.advice ? `<p><b>Advice:</b> ${esc(r.advice)}</p>` : ''}${r.override ? `<p><b>Allergy warning noted by the doctor:</b> ${esc(r.override)}</p>` : ''}`;
  $('sheet').showModal();
}
$('close').onclick = () => $('sheet').close();
$('print').onclick = () => window.print();

// ---- Page --------------------------------------------------------------------------------
function draw() {
  drawClinic();
  drawPhone();
  $('main').dataset.side = side;
  for (const b of $('switch').children) b.setAttribute('aria-pressed', b.dataset.side === side);
  $('phonetab').textContent = `${state.patients.find((p) => p.id === who).first}'s phone`;
  $('dot').hidden = !pendingGrant(state, who);
}
$('switch').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) { side = b.dataset.side; draw(); scrollTo(0, 0); }
});
$('reset').onclick = () => {
  for (const k of Object.keys(drafts)) delete drafts[k];
  who = 'asha'; side = 'clinic';
  run(() => seed(Date.now()));
  drawForm();
};
addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); draw(); } });
setInterval(() => {
  if (expire(state, Date.now()) !== state) run(() => expire(state, Date.now()));
  for (const el of document.querySelectorAll('[data-until]')) el.textContent = left(Number(el.dataset.until));
}, 500);

draw();
drawForm();
