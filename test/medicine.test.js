import test from 'node:test';
import assert from 'node:assert/strict';
import { check, dueToday, allDue, years, ageText, FREQ, DOSES } from '../src/medicine.js';
const m = (name, o = {}) => ({ name, dose: '1 tablet', freq: '1-0-1', food: 'after', days: 5, ...o }), ok = { allergies: 'None known', age: 40 };
test('allergy families, including Indian brand names', () => {
  for (const [a, n] of [['Penicillin rash', 'Amoxicillin 500 mg'], ['penicillin', 'Augmentin 625'], ['Brufen', 'Diclofenac 50 mg'], ['sulfa drugs', 'Cotrimoxazole DS'], ['azithromycin', 'Clarithromycin 250 mg'], ['Crocin', 'Paracetamol 650 mg'], ['Ciprofloxacin', 'Levofloxacin 500 mg']]) assert.match(check([m(n)], { ...ok, allergies: a })[0], /allergy recorded to this family/, `${a} / ${n}`);
  assert.match(check([m('Cefixime 200 mg')], { ...ok, allergies: 'Penicillin' })[0], /cross-react/);
  assert.match(check([m('Pantoprazole 40 mg')], { ...ok, allergies: 'pantoprazole - swelling' })[0], /matches an allergy/);
  assert.deepEqual(check([m('Amoxicillin 500 mg')], ok), []); assert.deepEqual(check([m('Cetirizine 10 mg')], { ...ok, allergies: 'Penicillin' }), []);
});
test('unasked allergies, repeats, two paracetamols, Schedule X, child without weight', () => {
  assert.match(check([m('Cetirizine')], { age: 40 })[0], /not been asked/); assert.match(check([m('Cetirizine 10 mg'), m('Tab. Cetirizine 5 mg')], ok)[0], /written twice/);
  assert.match(check([m('Dolo 650'), m('Combiflam')], ok)[0], /both contain paracetamol/); assert.match(check([m('Methylphenidate 10 mg')], ok)[0], /Schedule X/);
  assert.match(check([m('Zinc 20 mg')], { ...ok, age: 5 })[0], /no weight/); assert.deepEqual(check([m('Zinc 20 mg')], { ...ok, age: 5, weight: '18' }), []);
});
test('ages around birthdays', () => { assert.equal(years('2000-12-31', '2026-12-30'), 25); assert.equal(years('2000-12-30', '2026-12-30'), 26); assert.equal(ageText('2026-12-20', '2026-12-30'), 'under 1 month'); assert.equal(ageText('2026-01-30', '2026-12-30'), '11 months'); assert.equal(ageText('2025-11-30', '2026-12-30'), '13 months'); });
test("today's medicines stop on time, and weekly ones are never shown as daily", () => {
  const rx = { date: '2026-12-28', meds: [m('A', { days: 3 }), m('B', { days: 2 }), m('Methotrexate', { freq: 'weekly', days: 30 }), m('C', { freq: 'sos', days: 0 }), m('D', { freq: 'once', days: 0 })] }, d = dueToday(rx, '2026-12-30');
  assert.deepEqual(d.daily.map((x) => [x.time, x.meds.map((y) => y.name)]), [['Morning', ['A']], ['Night', ['A']]]); assert.deepEqual(d.other.map((x) => x.name), ['Methotrexate', 'C']); assert.equal(dueToday(rx, '2026-12-31').daily.length, 0);
});
test('every timing and dose has Hindi wording', () => { for (const v of Object.values(FREQ)) assert.match(v[1], /[\u0900-\u097F]/); for (const v of Object.values(DOSES)) assert.match(v, /[\u0900-\u097F]/); });
test('a medicine prescribed again is never listed twice', () => {
  const old = { date: '2026-12-28', issued_at: 1, meds: [m('Paracetamol 650 mg'), m('Zinc 20 mg')] }, now = { date: '2026-12-30', issued_at: 2, meds: [m('Paracetamol 500 mg', { freq: '1-0-0' })] }, d = allDue([old, now], '2026-12-30');
  assert.deepEqual(d.times.map(([t, x]) => [t, x.map((y) => y.name)]), [['Morning', ['Paracetamol 500 mg', 'Zinc 20 mg']], ['Night', ['Zinc 20 mg']]]); assert.equal(d.repeated, true);
  assert.deepEqual(allDue([old, { ...now, meds: [m('Combiflam')] }], '2026-12-30').paracetamol, ['Combiflam', 'Paracetamol 650 mg']);
});
