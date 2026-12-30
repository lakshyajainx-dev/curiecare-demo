// Finds test names, numbers, units and the lab's own printed range in the text of a report. Fixed rules, no guessing: a person checks every line.
const TESTS = [
  ['Haemoglobin', /h(?:a?e)moglobin(?!\s*a1c)|\bhgb\b|\bhb\b(?!\s*a1c)/], ['HbA1c', /hb\s*a1c|glycosylated h|glycated h/], ['White cells', /total (?:leuc|leuk)ocyte count|\btlc\b|\bwbc\b/], ['Platelets', /platelet count|platelets/], ['ESR', /\besr\b|erythrocyte sedimentation/],
  ['Fasting sugar', /(?:glucose|sugar)[\s,(-]*fasting|fasting (?:blood |plasma )?(?:glucose|sugar)|\bfbs\b/], ['Sugar after food', /(?:glucose|sugar)[\s,(-]*(?:pp|post)|post ?prandial|\bppbs\b/], ['Random sugar', /(?:glucose|sugar)[\s,(-]*random|random (?:blood )?(?:glucose|sugar)|\brbs\b/],
  ['Creatinine', /creatinine/], ['Urea', /\bblood urea(?! nitrogen)|\burea\b(?! nitrogen)/], ['Uric acid', /uric acid/], ['Sodium', /sodium/], ['Potassium', /potassium/], ['Calcium', /calcium/],
  ['Total cholesterol', /total cholesterol|cholesterol[\s,(-]*total/], ['LDL cholesterol', /(?<!v)ldl/], ['HDL cholesterol', /(?<!non[- ])hdl/], ['Triglycerides', /triglycerides?/], ['TSH', /\btsh\b|thyroid stimulating/],
  ['SGOT (AST)', /sgot|\bast\b/], ['SGPT (ALT)', /sgpt|\balt\b/], ['Bilirubin, total', /total bilirubin|bilirubin[\s,(-]*total/], ['Albumin', /\balbumin\b/], ['Vitamin D', /vitamin d|25[- ]?(?:oh|hydroxy)/], ['Vitamin B12', /vitamin b[- ]?12/], ['CRP', /\bcrp\b|c[- ]reactive/],
];
const UNIT = /(?:g|mg|µg|ug|mcg|ng|pg)\s*\/\s*(?:dl|l|ml)|(?:m?iu|µiu|uiu)\s*\/\s*(?:l|ml)|u\s*\/\s*l|m(?:mol|eq)\s*\/\s*l|mm\s*\/\s*(?:1st\s*)?hr?|(?:cells\s*)?\/\s*(?:cumm|cu\.?\s*mm|µl|ul)|(?:10\^3|lakhs?)\s*\/\s*(?:cumm|µl|ul)|%/i;
const N = String.raw`\d+(?:,\d{2,3})*(?:\.\d+)?`, num = (s) => Number(s.replaceAll(',', ''));

/** Values outside these are treated as misread and left for the person to type. Wide on purpose, in the units Indian labs usually print. */
const BELIEVABLE = { Haemoglobin: [2, 25], HbA1c: [3, 20], 'Fasting sugar': [10, 1000], 'Sugar after food': [10, 1000], 'Random sugar': [10, 1000], Creatinine: [0.1, 30], 'Uric acid': [0.5, 25], Sodium: [90, 200], Potassium: [1, 10], Calcium: [2, 20], 'Total cholesterol': [30, 1000], 'LDL cholesterol': [5, 800], 'HDL cholesterol': [3, 200], TSH: [0, 200], 'Bilirubin, total': [0.05, 60], Albumin: [0.5, 8], ESR: [0, 200] };
/** Usually printed with a decimal point, which photo reading often loses: 0.9 comes back as 09, and 13.4 as 134. */
const DECIMAL = new Set(['Haemoglobin', 'HbA1c', 'Creatinine', 'Uric acid', 'Potassium', 'Calcium', 'TSH', 'Bilirubin, total', 'Albumin', 'CRP', 'Vitamin D']);

/** value is null when the test was seen but its number cannot be trusted. photo: the text came from a picture, not from a PDF's own text. */
export function readReport(text, { photo = false } = {}) {
  const found = [];
  for (const raw of String(text).split(/\n+/)) {
    const line = raw.replace(/\s+/g, ' ').trim(), low = line.toLowerCase();
    for (const [test, re] of TESTS) {
      const m = low.match(re); if (!m || m.index > 40 || found.some((f) => f.test === test) || /ratio/.test(low.slice(0, m.index + m[0].length + 12))) continue;
      let rest = line.slice(m.index + m[0].length).replace(/\([^)\d]*\)/g, ' '); const v = rest.match(new RegExp(`(?<![\\w.])${N}(?![\\w^])|(?<![\\w.])${N}(?=\\s*(?:g|mg|µg|ng|pg|u|miu|%))`, 'i')); if (!v || v.index > 60) continue;
      rest = rest.slice(v.index + v[0].length); const cut = /^\s?[.,]\s?\d/.test(rest), lost = (t) => /^0\d/.test(t) || (photo && DECIMAL.has(test) && !t.includes('.')), limit = (t) => (t === undefined || lost(t) ? null : num(t)), [least, most] = BELIEVABLE[test] ?? [0, Infinity], n = num(v[0]);
      const unit = rest.match(UNIT), range = rest.match(new RegExp(`(${N})\\s*(?:-|–|to)\\s*(${N})`, 'i')), top = rest.match(new RegExp(`(?:<|up ?to|less than)\\s*(${N})`, 'i')), min = rest.match(new RegExp(`(?:>|more than)\\s*(${N})`, 'i'));
      let lo = limit(range ? range[1] : top ? undefined : min?.[1]), hi = limit(range ? range[2] : top?.[1]); if (range && (lo === null || hi === null || lo >= hi)) lo = hi = null;
      found.push({ test, value: cut || lost(v[0]) || n < least || n > most ? null : n, unit: unit ? unit[0].replace(/\s+/g, '') : '', low: lo, high: hi }); break;
    }
  }
  return found;
}

/** Two readings of the same picture: keeps only what both agree on. */
export function agree(a, b) {
  const both = (x, y) => (x === y ? x : null);
  return a.map((x) => { const y = b.find((q) => q.test === x.test) ?? {}; const lo = both(x.low, y.low), hi = both(x.high, y.high), same = x.low === y.low && x.high === y.high; return { ...x, value: both(x.value, y.value ?? null), unit: x.unit === y.unit ? x.unit : '', low: same ? lo : null, high: same ? hi : null }; }).concat(b.filter((y) => !a.some((x) => x.test === y.test)).map((y) => ({ ...y, value: null, low: null, high: null })));
}
