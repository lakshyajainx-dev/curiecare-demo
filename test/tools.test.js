import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { base32, codeAt, verify } from '../src/totp.js';
import { seal, unseal, sniff, multipart } from '../src/files.js';
import { prescriptionBundle } from '../src/fhir.js';
import { codeOf } from '../src/codes.js';
import { readNote } from '../public/quick.js';
import { agree, readReport } from '../public/labs.js';

test('sign-in codes match the published RFC 6238 examples and work once', () => {
  const k = Buffer.from('12345678901234567890'); for (const [t, c] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']]) assert.equal(codeAt(k, Math.floor(t / 30)), c);
  assert.equal(base32(Buffer.from('foobar')), 'MZXW6YTBOI'); assert.equal(verify(k, '287 082', 0, 1), 1); assert.equal(verify(k, '287082', 0, 2), 1, 'one step late is fine'); assert.equal(verify(k, '287082', 1, 1), null, 'used once'); assert.equal(verify(k, '287082', 0, 9), null); assert.equal(verify(k, '', 0, 1), null);
});
test('files are sealed to one record, and a changed byte is refused', () => {
  process.env.DATA_KEY = randomBytes(32).toString('base64'); const s = seal(Buffer.from('secret report'), 'doc:1'); assert.ok(!s.includes('secret')); assert.equal(unseal(s, 'doc:1').toString(), 'secret report'); assert.throws(() => unseal(s, 'doc:2')); s[s.length - 1] ^= 1; assert.throws(() => unseal(s, 'doc:1'));
  const k = process.env.DATA_KEY; delete process.env.DATA_KEY; assert.throws(() => seal(Buffer.from('x'), 'a'), /not set up/); process.env.DATA_KEY = k;
});
test('file type comes from the bytes, not the name', () => { assert.equal(sniff(Buffer.from('%PDF-1.7 x')), 'application/pdf'); assert.equal(sniff(Buffer.from('<html><script>')), null); assert.equal(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg'); });
test('a form with a file is read byte for byte', async () => {
  const bytes = Buffer.from([0, 13, 10, 45, 45, 255, 13, 10]), f = new FormData(); f.append('title', 'Blood test, जाँच'); f.append('r', '1'); f.append('r', '2'); f.append('file', new Blob([bytes]), 'a.pdf');
  const r = new Response(f), o = multipart(Buffer.from(await r.arrayBuffer()), r.headers.get('content-type')); assert.equal(o.title, 'Blood test, जाँच'); assert.deepEqual(o.r, ['1', '2']); assert.ok(o.file.data.equals(bytes));
});
test('shorthand fills the form', () => {
  const o = readNote('c/o fever 3 days\nBP 120/80 wt 58\ndx viral fever; pcm 650mg bd x 5 days after food\nTab cetirizine 10 mg hs 10d\nsyp ambroxol 5 ml tds 5/7\nmethotrexate 7.5 mg weekly x 4 weeks\ninv CBC, dengue NS1\nadv rest\nreview 3 days');
  assert.deepEqual(o.vitals, { bp: '120/80', weight: '58' }); assert.equal(o.complaints, 'fever 3 days'); assert.equal(o.diagnosis, 'viral fever'); assert.equal(o.tests, 'CBC, dengue NS1'); assert.equal(o.advice, 'rest'); assert.equal(o.followDays, 3); assert.deepEqual(o.left, []);
  assert.deepEqual(o.meds.map((m) => [m.name, m.dose, m.freq, m.food, m.days]), [['Paracetamol 650 mg', '', '1-0-1', 'after', '5'], ['Cetirizine 10 mg', '1 tablet', '0-0-1', 'any', '10'], ['Ambroxol', '5 ml', '1-1-1', 'any', '5'], ['Methotrexate 7.5 mg', '', 'weekly', 'any', '28']]);
});
test('shorthand it does not understand is handed back, never dropped or guessed', () => { const o = readNote('patient worried about work\ntab xyz 5 mg\nbd'); assert.deepEqual(o.left, ['patient worried about work', 'tab xyz 5 mg', 'bd']); assert.equal(o.meds.length, 0); });
test('report reader: names, numbers, Indian commas and printed ranges', () => {
  const r = readReport(`SAMPLE LAB\nHaemoglobin (Hb) 11.2 g/dL 12.0 - 15.0\nTotal Leucocyte Count (TLC) 7,800 /cumm 4000-11000\nPlatelet Count 1,50,000 /cumm 150000 - 410000\nHbA1c 7.4 % < 5.7\nGlucose, Fasting 142 mg/dL 70 - 100\nTSH 6.1 µIU/mL 0.4 to 4.2\nLDL/HDL Ratio 2.6\nHDL Cholesterol 41 mg/dL > 40\nPatient ID 99812`);
  assert.deepEqual(r.map((x) => [x.test, x.value, x.unit, x.low, x.high]), [['Haemoglobin', 11.2, 'g/dL', 12, 15], ['White cells', 7800, '/cumm', 4000, 11000], ['Platelets', 150000, '/cumm', 150000, 410000], ['HbA1c', 7.4, '%', null, 5.7], ['Fasting sugar', 142, 'mg/dL', 70, 100], ['TSH', 6.1, 'µIU/mL', 0.4, 4.2], ['HDL cholesterol', 41, 'mg/dL', 40, null]]);
  assert.deepEqual(readReport('Haemoglobin pending\nReport of Asha'), []);
});
test('FHIR document: every reference points at something inside it', () => {
  const r = { clinic_id: 'c1', code: 'ABC', date: '2026-12-30', issued_at: new Date(), status: 'issued', diagnosis: 'Viral fever', codes: [codeOf('B34.9 Viral infection')], meds: [{ name: 'Paracetamol 650 mg', dose: '1 tablet', freq: '1-0-1', food: 'after', days: 5, note: '' }, { name: 'ORS', dose: '1 sachet', freq: 'sos', food: 'any', days: 0, note: '' }], head: { patient: 'Asha Test', sex: 'Female', number: 1, doctor: 'Dr T', reg_no: '1', council: 'C', qualification: 'MBBS', clinic: 'K', address: 'A', phone: '919800000000' } };
  const b = prescriptionBundle(r, { born: '1992-01-01', phone: '' }, 'https://x.test'), urls = new Set(b.entry.map((e) => e.fullUrl)), refs = [...JSON.stringify(b.entry).matchAll(/"reference":"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(b.type, 'document'); assert.equal(b.entry[0].resource.resourceType, 'Composition'); assert.ok(refs.length > 8); for (const x of refs) assert.ok(urls.has(x)); assert.equal(b.entry[0].resource.section[0].entry.length, 2);
  const [a, o] = b.entry.filter((e) => e.resource.resourceType === 'MedicationRequest').map((e) => e.resource.dosageInstruction[0]); assert.equal(a.timing.repeat.frequency, 2); assert.equal(o.asNeededBoolean, true); assert.equal(o.timing, undefined);
});

test('photo reading leaves a number out when its decimal point looks lost', () => {
  const one = (t, o = { photo: true }) => readReport(t, o)[0];
  assert.equal(one('Haemoglobin 134 g/dL 12.0-15.0').value, null); assert.equal(one('Haemoglobin 134 g/dL 12.0-15.0', {}).value, null, 'not believable even in a PDF'); assert.equal(one('Haemoglobin 13.4 g/dL 12.0-15.0').value, 13.4);
  assert.deepEqual(one('Creatinine 09 mg/dL 06-12'), { test: 'Creatinine', value: null, unit: 'mg/dL', low: null, high: null }); assert.equal(one('Creatinine 12 mg/dL 0.6-1.2').value, null, '1.2 or 12? A person decides'); assert.equal(one('TSH 61 uIU/mL 04-42').value, null); assert.equal(one('Haemoglobin 13,4 g/dL').value, null); assert.equal(one('Haemoglobin 13 .4 g/dL').value, null);
  assert.equal(one('Creatinine 12 mg/dL', {}).value, 12, 'a PDF’s own text keeps its points'); assert.equal(one('Glucose, Fasting 142 mg/dL 70 - 100').value, 142); assert.equal(one('Platelet Count 2,10,000 /cumm 150000 - 410000').value, 210000);
  const a = readReport('TSH 6.1 uIU/mL 0.4-4.2\nGlucose, Fasting 142 mg/dL 70-100', { photo: true }), b = readReport('TSH 6.4 uIU/mL 0.4-4.2\nGlucose, Fasting 142 mg/dL 70-109\nSodium 140 mmol/L', { photo: true }), r = agree(a, b); assert.deepEqual(r.map((x) => [x.test, x.value, x.low]), [['TSH', null, 0.4], ['Fasting sugar', 142, null], ['Sodium', null, null]]);
});
