// Turns a doctor's shorthand into the prescription form. Fixed rules, no AI: it never guesses, and lists every line it could not place.
const SHORT = { pcm: 'Paracetamol', para: 'Paracetamol', amox: 'Amoxicillin', amoxyclav: 'Amoxicillin + Clavulanic acid', azithro: 'Azithromycin', azee: 'Azithromycin', cef: 'Cefixime', cetz: 'Cetirizine', ctz: 'Cetirizine', levocet: 'Levocetirizine', pan: 'Pantoprazole', omez: 'Omeprazole', ondem: 'Ondansetron', ors: 'Oral rehydration salts', metf: 'Metformin', amlo: 'Amlodipine', telma: 'Telmisartan', atorva: 'Atorvastatin', ibu: 'Ibuprofen', diclo: 'Diclofenac' };
const TIMES = [[/\b1-1-1-1\b|\bqid\b|\bqds\b/i, '1-1-1-1'], [/\b1-1-1\b|\btds\b|\btid\b/i, '1-1-1'], [/\b1-0-1\b|\bbd\b|\bbid\b/i, '1-0-1'], [/\b1-0-0\b|\bod\b/i, '1-0-0'], [/\b0-1-0\b/, '0-1-0'], [/\b0-0-1\b|\bhs\b/i, '0-0-1'], [/\bsos\b|\bprn\b/i, 'sos'], [/\bweekly\b/i, 'weekly'], [/\bstat\b/i, 'once']];
const VITAL = [['bp', /\bbp\s*:?\s*(\d{2,3}\s*\/\s*\d{2,3})\b/i], ['pulse', /\b(?:pulse|pr|hr)\s*:?\s*(\d{2,3})\b/i], ['temp', /\b(?:temp|temperature)\s*:?\s*(\d{2,3}(?:\.\d)?)\b/i], ['spo2', /\b(?:spo2|sats?)\s*:?\s*(\d{2,3})\b/i], ['weight', /\b(?:wt|weight)\s*:?\s*(\d{1,3}(?:\.\d)?)\b/i], ['height', /\b(?:ht|height)\s*:?\s*(\d{2,3})\b/i], ['sugar', /\b(?:sugar|rbs|fbs|grbs)\s*:?\s*(\d{2,4})\b/i]];
const HEADS = [['complaints', /^(?:c\/?o|complaints?(?: of)?)\s*:?\s+/i], ['diagnosis', /^(?:dx|diagnosis|imp(?:ression)?)\s*:?\s+/i], ['tests', /^(?:tests?|inv(?:estigations?)?|ix|labs?)\s*:?\s+/i], ['advice', /^(?:adv(?:ice|ised)?)\s*:?\s+/i]];
const FORM = /^(tab|tablet|cap|capsule|syp|syrup|inj|drops?|oint|ointment|cream|gel|inhaler)\b\.?\s*/i;
const title = (s) => s.replace(/^./, (x) => x.toUpperCase());

export function readNote(note) {
  const out = { complaints: '', diagnosis: '', tests: '', advice: '', followDays: 0, vitals: {}, meds: [], left: [] };
  for (const raw of String(note).split(/[\n;]+/)) {
    let line = raw.trim().replace(/[.,]+$/, ''); if (!line) continue;
    const head = HEADS.find(([, re]) => re.test(line)); if (head) { const t = line.replace(head[1], ''); out[head[0]] = [out[head[0]], t].filter(Boolean).join('\n'); continue; }
    const back = line.match(/^(?:review|f\/?u|follow[- ]?up|come back)\b.*?(\d{1,3})\s*(d|days?|w|wks?|weeks?|m|months?)\b/i); if (back) { out.followDays = +back[1] * (/^w/i.test(back[2]) ? 7 : /^m/i.test(back[2]) ? 30 : 1); continue; }
    const time = TIMES.find(([re]) => re.test(line));
    if (!time) {
      let rest = line; for (const [k, re] of VITAL) { const m = rest.match(re); if (m) { out.vitals[k] = m[1].replace(/\s/g, ''); rest = rest.replace(re, ''); } }
      rest = rest.replace(/\b(kg|cm|mmhg|bpm|mg\/dl|f)\b|[°%,]/gi, '').trim(); if (rest || rest === line) out.left.push(raw.trim()); continue;
    }
    const m = { name: '', dose: '', freq: time[1], food: 'any', days: '', note: '' }, take = (re) => { const x = line.match(re); if (x) line = line.replace(re, ' '); return x; };
    take(time[0]);
    const d = take(/(?:\bx|\bfor)?\s*\b(\d{1,3})\s*(?:\/7\b|d\b|days?\b|wks?\b|weeks?\b|months?\b)/i); if (d) m.days = String(+d[1] * (/w/i.test(d[0]) ? 7 : /m/i.test(d[0]) ? 30 : 1));
    if (take(/\b(?:after food|after meals?|pc)\b/i)) m.food = 'after'; else if (take(/\b(?:before food|before meals?|empty stomach|ac)\b/i)) m.food = 'before';
    const f = take(FORM), q = take(/\b(half|\d+(?:\.\d+)?)\s*(tab(?:let)?s?|cap(?:sule)?s?|ml|puffs?|drops?|sachets?)\b/i);
    if (q) { const n = q[1].toLowerCase(), u = q[2].toLowerCase(), one = +n === 1; m.dose = n === 'half' ? 'Half tablet' : /^tab/.test(u) ? `${n} tablet${one ? '' : 's'}` : /^cap/.test(u) ? `${n} capsule${one ? '' : 's'}` : u === 'ml' ? `${n} ml` : `${n} ${u.replace(/s$/, '')}${one ? '' : 's'}`; }
    else if (f && /^tab/i.test(f[1])) m.dose = '1 tablet'; else if (f && /^cap/i.test(f[1])) m.dose = '1 capsule';
    line = line.replace(/\s+/g, ' ').trim(); const w = line.match(/^([a-z]+)\b(.*)$/i); if (!w) { out.left.push(raw.trim()); continue; }
    m.name = title(`${SHORT[w[1].toLowerCase()] ?? w[1]}${w[2]}`).replace(/(\d)\s*(mg|mcg|ml|g|iu)\b/gi, (_, n, u) => `${n} ${u.toLowerCase() === 'iu' ? 'IU' : u.toLowerCase()}`);
    out.meds.push(m);
  }
  return out;
}
