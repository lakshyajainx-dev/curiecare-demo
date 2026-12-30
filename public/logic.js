// The access rules. Pure functions: time is passed in, so expiry is easy to test.
// In this demo they run in the browser. A real product must enforce them on a server.

export const SCOPES = { prescriptions: 'Past prescriptions', allergies: 'Allergies', conditions: 'Conditions' };
export const DURATIONS = { 1: '1 minute', 15: '15 minutes', 60: '1 hour', 1440: '1 day' };
export const FOOD = { after: 'After food', before: 'Before food', any: 'Any time' };

const DAY = 86400000;
const med = (name, strength, dose, days, food = 'after') => ({ name, strength, dose, days, food });

export function seed(now) {
  return {
    seq: 3,
    patients: [
      { id: 'asha', name: 'Asha Verma', first: 'Asha', age: 34, sex: 'F', allergies: ['Penicillin'], conditions: ['Migraine'] },
      { id: 'imran', name: 'Imran Sheikh', first: 'Imran', age: 58, sex: 'M', allergies: [], conditions: ['Type 2 diabetes', 'High blood pressure'] },
      { id: 'leela', name: 'Leela Thomas', first: 'Leela', age: 67, sex: 'F', allergies: ['NSAIDs'], conditions: ['Osteoarthritis'] },
    ],
    prescriptions: [
      { id: 'rx-1', patientId: 'asha', at: now - 96 * DAY, clinic: 'Lakeside Clinic', doctor: 'Dr. N. Iyer', diagnosis: 'Migraine', meds: [med('Paracetamol', '650 mg', [1, 0, 1], 3)], advice: 'Rest in a dark room. Drink water.' },
      { id: 'rx-2', patientId: 'imran', at: now - 31 * DAY, clinic: 'City Health Centre', doctor: 'Dr. P. Menon', diagnosis: 'Type 2 diabetes, review', meds: [med('Metformin', '500 mg', [1, 0, 1], 30), med('Amlodipine', '5 mg', [1, 0, 0], 30, 'any')], advice: 'Walk 30 minutes a day.' },
      { id: 'rx-3', patientId: 'leela', at: now - 58 * DAY, clinic: 'Lakeside Clinic', doctor: 'Dr. N. Iyer', diagnosis: 'Knee pain', meds: [med('Paracetamol', '500 mg', [1, 1, 1], 5)], advice: 'Gentle exercise. Avoid stairs.' },
    ],
    grants: [{ id: 'g-0', patientId: 'asha', reason: 'Fever and sore throat', status: 'pending', requestedAt: now - 20000 }],
    log: [{ patientId: 'asha', at: now - 20000, text: 'Dr. Kavya Rao asked to see your records' }],
  };
}

const next = (s, patientId, now, text, change) => ({
  ...s, ...change, seq: s.seq + 1, log: [{ patientId, at: now, text }, ...s.log],
});
const patientOf = (s, id) => {
  const p = s.patients.find((x) => x.id === id);
  if (!p) throw new Error('No such patient.');
  return p;
};

export const pendingGrant = (s, patientId) => s.grants.find((g) => g.patientId === patientId && g.status === 'pending');
export const activeGrant = (s, patientId, now) => s.grants.find((g) => g.patientId === patientId && g.status === 'active' && g.expiresAt > now);
export const latestGrant = (s, patientId) => s.grants.find((g) => g.patientId === patientId);

export function requestAccess(s, patientId, reason, now) {
  patientOf(s, patientId);
  if (!reason.trim()) throw new Error('Say why you need the records. The patient sees this.');
  if (pendingGrant(s, patientId)) throw new Error('A request is already waiting for the patient.');
  if (activeGrant(s, patientId, now)) throw new Error('You already have access.');
  const g = { id: `g-${s.seq + 1}`, patientId, reason: reason.trim().slice(0, 120), status: 'pending', requestedAt: now };
  return next(s, patientId, now, 'Dr. Kavya Rao asked to see your records', { grants: [g, ...s.grants] });
}

const change = (s, id, patch) => s.grants.map((g) => (g.id === id ? { ...g, ...patch } : g));

export function approve(s, patientId, { minutes, scopes }, now) {
  const g = pendingGrant(s, patientId);
  if (!g) throw new Error('There is no request to approve.');
  if (!(minutes in DURATIONS)) throw new Error('Choose how long to share for.');
  const allowed = Object.keys(SCOPES).filter((k) => scopes.includes(k));
  const what = allowed.length ? allowed.map((k) => SCOPES[k].toLowerCase()).join(', ') : 'nothing from your history';
  return next(s, patientId, now, `You allowed Dr. Kavya Rao in for ${DURATIONS[minutes]}, sharing ${what}`, {
    grants: change(s, g.id, { status: 'active', scopes: allowed, expiresAt: now + minutes * 60000 }),
  });
}
export function refuse(s, patientId, now) {
  const g = pendingGrant(s, patientId);
  if (!g) throw new Error('There is no request to refuse.');
  return next(s, patientId, now, 'You refused the request', { grants: change(s, g.id, { status: 'refused' }) });
}
export function revoke(s, patientId, now) {
  const g = activeGrant(s, patientId, now);
  if (!g) throw new Error('Nobody has access right now.');
  return next(s, patientId, now, 'You ended Dr. Kavya Rao’s access', { grants: change(s, g.id, { status: 'ended' }) });
}

/** Closes any access whose time is up and writes it to the patient's log. Returns the same object if nothing changed. */
export function expire(s, now) {
  return s.grants
    .filter((g) => g.status === 'active' && g.expiresAt <= now)
    .reduce((acc, g) => next(acc, g.patientId, g.expiresAt, 'Dr. Kavya Rao’s access ran out', { grants: change(acc, g.id, { status: 'expired' }) }), s);
}

/** The only way the clinic side reads a record. Anything not shared comes back as null. */
export function doctorView(s, patientId, now) {
  const { id, name, first, age, sex, allergies, conditions } = patientOf(s, patientId);
  const who = { id, name, first, age, sex };
  const g = activeGrant(s, patientId, now);
  if (!g) return { ...who, open: false };
  const has = (k) => g.scopes.includes(k);
  return {
    ...who, open: true, expiresAt: g.expiresAt, reason: g.reason,
    allergies: has('allergies') ? allergies : null,
    conditions: has('conditions') ? conditions : null,
    prescriptions: s.prescriptions
      .filter((r) => r.patientId === patientId && (has('prescriptions') || r.grantId === g.id))
      .sort((a, b) => b.at - a.at),
    historyShared: has('prescriptions'),
  };
}

// A tiny list to show the idea. It is not a clinical safety check.
const FAMILIES = {
  Penicillin: ['amoxicillin', 'ampicillin', 'penicillin', 'amoxiclav', 'piperacillin'],
  NSAIDs: ['ibuprofen', 'diclofenac', 'naproxen', 'aspirin', 'aceclofenac', 'ketorolac'],
};
export function allergyClash(name, allergies) {
  const n = name.toLowerCase();
  return (allergies ?? []).find((a) => FAMILIES[a]?.some((m) => n.includes(m))) ?? null;
}

export const units = (m) => m.dose.reduce((a, b) => a + b, 0) * m.days;

export function checkDraft(draft) {
  const problems = [];
  if (!draft.diagnosis.trim()) problems.push('Add a diagnosis or reason for the visit.');
  const meds = draft.meds.filter((m) => m.name.trim() || m.strength.trim());
  if (!meds.length && !draft.advice.trim()) problems.push('Add a medicine or some advice.');
  for (const m of meds) {
    const label = m.name.trim() || 'A medicine';
    if (!m.name.trim()) problems.push('Name every medicine.');
    if (!m.strength.trim()) problems.push(`${label}: add the strength, such as 500 mg.`);
    if (!m.dose.some((d) => d > 0)) problems.push(`${label}: choose when to take it.`);
    if (!Number.isInteger(m.days) || m.days < 1 || m.days > 180) problems.push(`${label}: days must be between 1 and 180.`);
  }
  return { problems, meds };
}

export function issue(s, patientId, draft, now) {
  const view = doctorView(s, patientId, now);
  if (!view.open) throw new Error(`${view.first} is not sharing access now. Ask again to issue this.`);
  const { problems, meds } = checkDraft(draft);
  if (problems.length) throw new Error(problems[0]);
  for (const m of meds) {
    const clash = allergyClash(m.name, view.allergies);
    if (clash && !draft.override?.trim()) throw new Error(`${m.name.trim()} may clash with the recorded ${clash} allergy. Change it, or write why you are going ahead.`);
  }
  const rx = {
    id: `rx-${s.seq + 1}`, patientId, grantId: activeGrant(s, patientId, now).id, at: now,
    clinic: 'CurieCare demo clinic', doctor: 'Dr. Kavya Rao', diagnosis: draft.diagnosis.trim(),
    meds: meds.map((m) => ({ name: m.name.trim(), strength: m.strength.trim(), dose: m.dose, days: m.days, food: m.food })),
    advice: draft.advice.trim(), override: draft.override?.trim() || '',
  };
  return { state: next(s, patientId, now, 'Dr. Kavya Rao sent you a new prescription', { prescriptions: [rx, ...s.prescriptions] }), rx };
}
