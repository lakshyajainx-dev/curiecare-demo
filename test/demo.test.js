import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/demo/logic.js';

const T = 1_800_000_000_000;
const MIN = 60000;
const all = Object.keys(L.SCOPES);
const med = (o = {}) => ({ name: 'Paracetamol', strength: '500 mg', dose: [1, 0, 1], days: 3, food: 'after', ...o });
const draft = (o = {}) => ({ diagnosis: 'Fever', meds: [med()], advice: '', ...o });
const open = (scopes = all, minutes = 15) => L.approve(L.seed(T), 'asha', { minutes, scopes }, T);

test('before approval the clinic sees only who the patient is', () => {
  const v = L.doctorView(L.seed(T), 'asha', T);
  assert.equal(v.open, false);
  assert.deepEqual(Object.keys(v).sort(), ['age', 'first', 'id', 'name', 'open', 'sex']);
});

test('approval opens only what the patient ticked', () => {
  const v = L.doctorView(open(['allergies']), 'asha', T);
  assert.deepEqual(v.allergies, ['Penicillin']);
  assert.equal(v.conditions, null);
  assert.deepEqual(v.prescriptions, []);
});

test('access for one patient opens nobody else', () => {
  assert.equal(L.doctorView(open(), 'imran', T).open, false);
});

test('access stops at the exact end time, even before the clean-up runs', () => {
  const s = open(all, 1);
  assert.equal(L.doctorView(s, 'asha', T + MIN - 1).open, true);
  assert.equal(L.doctorView(s, 'asha', T + MIN).open, false);
  assert.throws(() => L.issue(s, 'asha', draft(), T + MIN), /not sharing/);
});

test('expiry is logged once', () => {
  const s = L.expire(open(all, 1), T + 2 * MIN);
  assert.match(s.log[0].text, /ran out/);
  assert.equal(s.log[0].at, T + MIN);
  assert.equal(L.expire(s, T + 3 * MIN), s);
});

test('the patient can end access early', () => {
  const s = L.revoke(open(), 'asha', T + 5);
  assert.equal(L.doctorView(s, 'asha', T + 6).open, false);
  assert.throws(() => L.revoke(s, 'asha', T + 7));
});

test('refusing keeps the record closed and lets the doctor ask again', () => {
  const s = L.refuse(L.seed(T), 'asha', T);
  assert.equal(L.doctorView(s, 'asha', T).open, false);
  assert.ok(L.pendingGrant(L.requestAccess(s, 'asha', 'Follow-up', T + 1), 'asha'));
});

test('no double requests, blank reasons or made-up durations', () => {
  assert.throws(() => L.requestAccess(L.seed(T), 'asha', 'x', T), /already waiting/);
  assert.throws(() => L.requestAccess(L.seed(T), 'imran', '  ', T), /Say why/);
  assert.throws(() => L.requestAccess(open(), 'asha', 'x', T), /already have/);
  assert.throws(() => L.approve(L.seed(T), 'asha', { minutes: 999999, scopes: all }, T), /how long/);
});

test('a prescription reaches the patient and the clinic keeps sight of it this visit only', () => {
  const { state, rx } = L.issue(open(['allergies']), 'asha', draft(), T + 1);
  assert.equal(state.prescriptions[0].id, rx.id);
  assert.equal(L.doctorView(state, 'asha', T + 2).prescriptions.length, 1);
  const later = L.approve(L.requestAccess(L.revoke(state, 'asha', T + 3), 'asha', 'Review', T + 4), 'asha', { minutes: 15, scopes: [] }, T + 5);
  assert.equal(L.doctorView(later, 'asha', T + 6).prescriptions.length, 0);
});

test('a clash with a shared allergy needs a written reason', () => {
  const d = draft({ meds: [med({ name: 'Amoxicillin' })] });
  assert.throws(() => L.issue(open(), 'asha', d, T), /Penicillin/);
  assert.equal(L.issue(open(), 'asha', { ...d, override: 'Tolerated before' }, T).rx.override, 'Tolerated before');
  assert.ok(L.issue(open(['conditions']), 'asha', d, T).rx); // not shared, so the clinic cannot know
});

test('drafts are checked', () => {
  assert.equal(L.checkDraft(draft()).problems.length, 0);
  assert.ok(L.checkDraft(draft({ diagnosis: '' })).problems.length);
  assert.ok(L.checkDraft(draft({ meds: [med({ dose: [0, 0, 0] })] })).problems.length);
  assert.ok(L.checkDraft(draft({ meds: [med({ days: NaN })] })).problems.length);
  assert.ok(L.checkDraft(draft({ meds: [] })).problems.length);
  assert.equal(L.checkDraft(draft({ meds: [], advice: 'Rest' })).problems.length, 0);
  assert.equal(L.units(med({ dose: [1, 1, 1], days: 5 })), 15);
});
