// Dosing words and safety checks. Pure functions, covered by test/medicine.test.js.
// These checks are a small safety net. They do NOT cover drug interactions, dose limits, pregnancy or kidney and liver disease.
import { today } from './core.js';

export const FREQ = {
  '1-0-1': ['Morning and night', 'सुबह और रात', ['Morning', 'Night']], '1-0-0': ['Morning', 'सुबह', ['Morning']], '0-0-1': ['Night', 'रात', ['Night']], '0-1-0': ['Afternoon', 'दोपहर', ['Afternoon']],
  '1-1-1': ['Morning, afternoon and night', 'सुबह, दोपहर और रात', ['Morning', 'Afternoon', 'Night']], '1-1-1-1': ['Four times a day', 'दिन में चार बार', ['Morning', 'Afternoon', 'Evening', 'Night']],
  sos: ['Only when needed', 'सिर्फ़ ज़रूरत पड़ने पर', []], weekly: ['Once a WEEK, not daily', 'हफ़्ते में सिर्फ़ एक बार, रोज़ नहीं', []], once: ['One time only', 'सिर्फ़ एक बार', []],
};
export const FOOD = { after: ['After food', 'खाने के बाद'], before: ['Before food', 'खाने से पहले'], any: ['', ''] };
export const DOSES = { '1 tablet': '1 गोली', 'Half tablet': 'आधी गोली', '2 tablets': '2 गोलियाँ', '1 capsule': '1 कैप्सूल', '2.5 ml': '2.5 मिली', '5 ml': '5 मिली', '10 ml': '10 मिली', '1 puff': '1 पफ़', '2 puffs': '2 पफ़', '1 drop': '1 बूँद', '2 drops': '2 बूँदें', '1 sachet': '1 पाउच', 'Apply thinly': 'पतली परत लगाएँ' };
export const COMMON = ['Paracetamol 500 mg', 'Paracetamol 650 mg', 'Ibuprofen 400 mg', 'Amoxicillin 500 mg', 'Amoxicillin + Clavulanic acid 625 mg', 'Azithromycin 500 mg', 'Cefixime 200 mg', 'Cetirizine 10 mg', 'Levocetirizine 5 mg', 'Montelukast 10 mg', 'Pantoprazole 40 mg', 'Omeprazole 20 mg', 'Ondansetron 4 mg', 'Domperidone 10 mg', 'Oral rehydration salts', 'Zinc 20 mg', 'Metformin 500 mg', 'Glimepiride 1 mg', 'Amlodipine 5 mg', 'Telmisartan 40 mg', 'Atorvastatin 10 mg', 'Aspirin 75 mg', 'Levothyroxine 50 mcg', 'Vitamin D3 60000 IU', 'Iron + Folic acid', 'Calcium + Vitamin D3', 'Salbutamol inhaler 100 mcg', 'Albendazole 400 mg', 'Clotrimazole cream 1%', 'Diclofenac gel 1%'];

/** Whole years, counted properly around birthdays. */
export function years(born, on = today()) { const [a, b, c] = born.split('-').map(Number), [x, y, z] = on.split('-').map(Number); return x - a - (y < b || (y === b && z < c) ? 1 : 0); }
export function ageText(born, on = today()) { const n = years(born, on); if (n >= 2) return `${n} years`; const [a, b, c] = born.split('-').map(Number), [x, y, z] = on.split('-').map(Number), m = (x - a) * 12 + y - b - (z < c ? 1 : 0); return m < 1 ? 'under 1 month' : `${m} month${m === 1 ? '' : 's'}`; }

const FAMILIES = {
  penicillin: ['penicillin', 'amoxicillin', 'amoxycillin', 'ampicillin', 'cloxacillin', 'piperacillin', 'augmentin', 'amoxyclav', 'clavulan', 'moxikind', 'mox '],
  cephalosporin: ['cephalosporin', 'cef', 'ceph', 'taxim'], sulfa: ['sulfa', 'sulpha', 'sulfon', 'cotrimoxazole', 'co-trimoxazole', 'septran', 'bactrim'],
  'painkiller (NSAID)': ['nsaid', 'ibuprofen', 'diclofenac', 'aceclofenac', 'aspirin', 'disprin', 'ecosprin', 'naproxen', 'ketorolac', 'mefenamic', 'meftal', 'nimesulide', 'indomethacin', 'piroxicam', 'etoricoxib', 'combiflam', 'brufen', 'voveran'],
  quinolone: ['quinolone', 'floxacin'], macrolide: ['macrolide', 'azithromycin', 'erythromycin', 'clarithromycin', 'roxithromycin', 'azithral'], paracetamol: ['paracetamol', 'acetaminophen', 'dolo', 'crocin', 'calpol', 'combiflam'],
};
const SCHEDULE_X = ['ketamine', 'methylphenidate', 'amphetamine', 'amfetamine', 'secobarbital', 'pentobarbital', 'amobarbital', 'phencyclidine', 'methaqualone', 'glutethimide'];
const has = (text, words) => words.some((w) => `${text.toLowerCase()} `.includes(w));
const base = (name) => name.toLowerCase().replace(/\b(tab|tablet|cap|capsule|syrup|syp|inj)\b\.?/g, '').replace(/[\d.,]+\s*(mg|mcg|g|ml|iu|%)?/g, '').trim();

/** Returns plain-language warnings the doctor must read before issuing. */
export function check(meds, { allergies = '', age = 30, weight } = {}) {
  const out = [], none = /^\s*(none|no|nil|nkda|na)\b/i.test(allergies);
  if (!allergies.trim() && meds.length) out.push('Allergies have not been asked. Ask the patient, then record the answer.');
  const words = none ? [] : allergies.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !['allergy', 'allergic', 'medicine', 'medicines', 'known', 'tablet', 'tablets', 'drugs', 'rash', 'with', 'from', 'food'].includes(w));
  for (const m of meds) {
    const fam = none ? [] : Object.entries(FAMILIES).filter(([, w]) => has(allergies, w) && has(m.name, w)).map(([n]) => n);
    if (fam.length) out.push(`${m.name}: the patient has an allergy recorded to this family (${fam.join(', ')}).`);
    else if (words.some((w) => m.name.toLowerCase().includes(w))) out.push(`${m.name}: matches an allergy recorded for this patient.`);
    else if (!none && has(allergies, FAMILIES.penicillin) && has(m.name, FAMILIES.cephalosporin)) out.push(`${m.name}: penicillin allergy recorded. Cephalosporins can sometimes cross-react.`);
    if (has(m.name, SCHEDULE_X)) out.push(`${m.name}: Schedule X medicine. The pharmacy needs this prescription in duplicate.`);
  }
  const seen = new Map();
  for (const m of meds) { const b = base(m.name); if (seen.has(b)) out.push(`${m.name}: the same medicine is written twice.`); seen.set(b, m); }
  const para = meds.filter((m) => has(m.name, FAMILIES.paracetamol)); if (para.length > 1 && new Set(para.map((m) => base(m.name))).size > 1) out.push(`${para.map((m) => m.name).join(' and ')}: both contain paracetamol.`);
  if (age < 12 && meds.length && !weight) out.push('This is a child under 12 and no weight is recorded today.');
  return out;
}
/** What is due today from one prescription. Weekly and as-needed medicines are listed apart, never as daily. */
export function dueToday(rx, on = today()) {
  const day = Math.round((Date.parse(on) - Date.parse(rx.date)) / 864e5), live = rx.meds.filter((m) => day >= 0 && (!m.days || day < m.days));
  return { daily: ['Morning', 'Afternoon', 'Evening', 'Night'].map((t) => ({ time: t, meds: live.filter((m) => FREQ[m.freq][2].includes(t)) })).filter((x) => x.meds.length), other: live.filter((m) => m.freq !== 'once' && !FREQ[m.freq][2].length) };
}

/** Joins several prescriptions, newest first. A medicine written again is shown once, as last written, so nobody takes it twice. */
export function allDue(list, on = today()) {
  const seen = new Set(), names = [], daily = new Map(), other = []; let repeated = false;
  for (const rx of [...list].sort((a, b) => a.date === b.date ? (a.issued_at < b.issued_at ? 1 : -1) : a.date < b.date ? 1 : -1)) {
    const fresh = rx.meds.filter((m) => { const old = seen.has(base(m.name)); if (old) repeated = true; return !old; }), d = dueToday({ ...rx, meds: fresh }, on);
    for (const m of rx.meds) seen.add(base(m.name));
    for (const x of d.daily) daily.set(x.time, [...(daily.get(x.time) ?? []), ...x.meds]);
    other.push(...d.other); names.push(...new Set([...d.daily.flatMap((x) => x.meds), ...d.other].map((m) => m.name)));
  }
  const paracetamol = names.filter((n) => has(n, FAMILIES.paracetamol));
  return { times: ['Morning', 'Afternoon', 'Evening', 'Night'].filter((t) => daily.has(t)).map((t) => [t, daily.get(t)]), other, repeated, paracetamol: paracetamol.length > 1 ? paracetamol : [] };
}
