// Two made-up clinics, one made-up family. Deleted after 24 hours.
import { randomUUID, randomInt } from 'node:crypto';
import { addDays, hashPassword, today, token } from './core.js';
import { ageText } from './medicine.js';
import { seal } from './files.js';

/** A one-page PDF with plain lines of text, for the made-up report. */
export function tinyPdf(lines) {
  const text = `BT /F1 12 Tf 60 780 Td 20 TL ${lines.map((l) => `(${l.replace(/[\\()]/g, '\\$&')}) Tj T*`).join(' ')} ET`, parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${text.length}>>stream\n${text}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let out = '%PDF-1.4\n'; const at = parts.map((x, i) => { const n = out.length; out += `${i + 1} 0 obj${x}endobj\n`; return n; }), xref = out.length;
  return Buffer.from(`${out}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`, 'latin1');
}

export async function clearSamples(db) {
  await db.q(`delete from clinics where demo_id is not null and created_at < now() - interval '24 hours'`);
  await db.q(`delete from users where demo_id is not null and created_at < now() - interval '24 hours'`);
}

export async function makeSample(db) {
  await clearSamples(db);
  return db.tx(async (t) => {
    const demo = randomUUID(), now = today(), pass = await hashPassword(token()), id = async (sql, a) => (await t.one(`${sql} returning id`, a)).id;
    const user = (n, k) => id('insert into users(name,login,pass,demo_id) values($1,$2,$3,$4)', [n, `${k}-${token(9)}@sample.invalid`.toLowerCase(), pass, demo]);
    const clinic = async (key, name, address, dr, qual, reg) => {
      const k = { name, address, phone: '910000000000', id: await id('insert into clinics(name,address,phone,fee,demo_id) values($1,$2,$3,300,$4)', [name, address, '910000000000', demo]), u: await user(dr, key) };
      k.member = await id(`insert into members(clinic_id,user_id,role,admin,qualification,reg_no,council,status) values($1,$2,'doctor',true,$3,$4,'Sample Medical Council','verified')`, [k.id, k.u, qual, reg]); k.head = { doctor: dr, qualification: qual, reg_no: reg, council: 'Sample Medical Council', clinic: name, address, phone: k.phone }; return k;
    };
    const a = await clinic('a', 'Sample Family Clinic', '12 Example Road, New Delhi', 'Dr Kavita Rao (sample)', 'MBBS, MD (Medicine)', 'SAMPLE-1001'), b = await clinic('b', 'Sample Skin Clinic', '4 Example Lane, New Delhi', 'Dr Arjun Sen (sample)', 'MBBS, DVD', 'SAMPLE-1002');
    const asha = await user('Asha Verma', 'p'), me = await id(`insert into people(user_id,name,relation) values($1,'Asha Verma','Me')`, [asha]), mum = await id(`insert into people(user_id,name,relation) values($1,'Kamla Verma','Parent')`, [asha]);
    const patient = async (k, n, name, sex, age, allergies, conditions, person = null) => { const born = addDays(now, -Math.round(age * 365.25) - 40); return { name, sex, born, allergies, number: n, k, id: await id('insert into patients(clinic_id,number,name,sex,born,allergies,conditions,consent_on,person_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9)', [k.id, n, name, sex, born, allergies, conditions, addDays(now, -60), person]) }; };
    const pa = await patient(a, 1, 'Asha Verma', 'Female', 34, 'Penicillin (rash)', '', me), pk = await patient(a, 2, 'Kamla Verma', 'Female', 62, 'None known', 'High blood pressure', mum), pr = await patient(a, 3, 'Rohan Das', 'Male', 7, 'None known', ''), ps = await patient(a, 4, 'Salim Khan', 'Male', 51, '', 'Diabetes'), pb = await patient(b, 1, 'Asha Verma', 'Female', 34, 'Penicillin (rash)', '', me);
    const m = (name, dose, freq, food, days, note = '') => ({ name, dose, freq, food, days, note });
    const rx = (p, ago, diagnosis, complaints, meds, o = {}) => t.q('insert into prescriptions(id,clinic_id,patient_id,member_id,code,date,head,vitals,complaints,diagnosis,tests,advice,meds,follow_up) values($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13::jsonb,$14)', [randomUUID(), p.k.id, p.id, p.k.member, `SAMPLE${randomInt(1e9, 1e10)}`, addDays(now, -ago), JSON.stringify({ ...p.k.head, patient: p.name, age: ageText(p.born), sex: p.sex, number: p.number, guardian: '', allergies: p.allergies }), JSON.stringify(o.vitals ?? {}), complaints, diagnosis, o.tests ?? '', o.advice ?? '', JSON.stringify(meds), o.follow ? addDays(now, o.follow) : null]);
    await rx(pa, 2, 'Viral fever', 'Fever and body ache for 2 days', [m('Paracetamol 650 mg', '1 tablet', '1-0-1', 'after', 5), m('Oral rehydration salts', '1 sachet', 'sos', 'any', 5)], { vitals: { temp: '101', bp: '118/76', weight: '58' }, advice: 'Rest. Drink plenty of water.', follow: 3 });
    await rx(pb, 5, 'Contact dermatitis', 'Itchy patch on the wrist', [m('Cetirizine 10 mg', '1 tablet', '0-0-1', 'any', 10, 'May cause sleepiness')], { advice: 'Avoid the metal strap.' });
    await rx(pk, 20, 'Hypertension', 'Routine review', [m('Amlodipine 5 mg', '1 tablet', '1-0-0', 'any', 30)], { vitals: { bp: '138/86', weight: '66' }, tests: 'Serum creatinine, potassium', follow: 6 });
    await rx(ps, 34, 'Type 2 diabetes', 'Routine review', [m('Metformin 500 mg', '1 tablet', '1-0-1', 'after', 30)], { vitals: { sugar: '168', bp: '130/84' }, follow: -4 });
    for (const [i, [p, reason, status, vit, paid]] of [[pr, 'Cough', 'done', { temp: '99', weight: '21' }, 300], [pa, 'Fever review', 'waiting', { temp: '98.6', bp: '116/74' }, 300], [ps, 'Diabetes review', 'waiting', {}, 0], [pk, 'BP check', 'waiting', {}, 0]].entries())
      await t.q('insert into visits(clinic_id,patient_id,date,token,reason,status,vitals,fee,paid,mode) values($1,$2,$3,$4,$5,$6,$7::jsonb,300,$8,$9)', [a.id, p.id, now, i + 1, reason, status, JSON.stringify(vit), paid, paid ? 'upi' : '']);
    await rx(pr, 0, 'Common cold', 'Cough and runny nose', [m('Paracetamol 250 mg / 5 ml syrup', '5 ml', 'sos', 'after', 3)], { vitals: { temp: '99', weight: '21' }, advice: 'Come back if breathing is fast or fever lasts 3 days.' });
    await t.q(`insert into grants(person_id,clinic_id,patient_id,status,asked_by,expires_at) values($1,$2,$3,'active','Dr Kavita Rao (sample)',now()+interval '7 days')`, [me, a.id, pa.id]);
    await t.q(`insert into grants(person_id,clinic_id,patient_id,status,asked_by) values($1,$2,$3,'asked','Dr Kavita Rao (sample)')`, [mum, a.id, pk.id]);
    await t.q(`insert into templates(member_id,name,body) values($1,'Viral fever',$2::jsonb)`, [a.member, JSON.stringify({ complaints: 'Fever, body ache', diagnosis: 'Viral fever', tests: '', advice: 'Rest. Drink plenty of water. Come back if fever lasts 3 days.', meds: [m('Paracetamol 650 mg', '1 tablet', '1-1-1', 'after', 3), m('Oral rehydration salts', '1 sachet', 'sos', 'any', 0)] })]);
    const num = (p, ago, test, value, unit, low, high, doc = null) => t.q('insert into results(clinic_id,patient_id,document_id,date,test,value,unit,low,high,added_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [p.k.id, p.id, doc, addDays(now, -ago), test, value, unit, low, high, 'Dr Kavita Rao (sample)']);
    for (const [ago, v] of [[270, 8.6], [180, 8.1], [95, 7.6]]) await num(ps, ago, 'HbA1c', v, '%', null, 5.7);
    for (const [ago, bp, weight] of [[200, '152/96', '69'], [140, '146/92', '68'], [80, '142/88', '67']]) await rx(pk, ago, 'Hypertension', 'Routine review', [m('Amlodipine 5 mg', '1 tablet', '1-0-0', 'any', 30)], { vitals: { bp, weight } });
    const doc = randomUUID(), day2 = addDays(now, -1), pdf = tinyPdf(['SAMPLE LABORATORY (made-up report, not a real patient)', 'Patient: Asha Verma    34 / Female', `Date: ${day2}`, '', 'Test    Result    Unit    Reference range', 'Haemoglobin (Hb)    11.2    g/dL    12.0 - 15.0', 'Total Leucocyte Count (TLC)    7,800    /cumm    4000 - 11000', 'Platelet Count    1,95,000    /cumm    150000 - 410000']);
    await t.q(`insert into documents(id,clinic_id,patient_id,title,kind,date,mime,size,data,added_by) values($1,$2,$3,'Blood count','lab',$4,'application/pdf',$5,$6,'Dr Kavita Rao (sample)')`, [doc, a.id, pa.id, day2, pdf.length, seal(pdf, `doc:${doc}`)]);
    await num(pa, 1, 'Haemoglobin', 11.2, 'g/dL', 12, 15, doc); await num(pa, 1, 'Platelets', 195000, '/cumm', 150000, 410000, doc); await num(pa, 190, 'Haemoglobin', 10.4, 'g/dL', 12, 15);
    await t.q(`insert into appointments(clinic_id,patient_id,date,time,reason,status) values($1,$2,$3,'18:30','BP check','booked'),($1,$4,$5,'','Sugar review','asked')`, [a.id, pk.id, addDays(now, 3), ps.id, addDays(now, 2)]);
    return { doctor: a.u, patient: asha };
  });
}
