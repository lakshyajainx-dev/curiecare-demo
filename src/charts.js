// Small line charts, one measurement each, drawn on the server. Every chart has its table underneath.
import { html, raw, day } from './core.js';

/** rows: { name, unit, low, high, points: [{ date, v: [numbers] }] }, oldest first. Two numbers per point are drawn as two labelled lines (blood pressure). */
export function numberCard(s) {
  const W = 340, H = 150, L = 40, R = 52, T = 14, B = 26, pts = s.points, all = pts.flatMap((p) => p.v), t = pts.map((p) => Date.parse(p.date));
  const last = pts.at(-1), show = (p) => p.v.join('/'), flag = (p) => p.v.length === 1 && (p.high != null && p.v[0] > p.high ? 'above the printed range' : p.low != null && p.v[0] < p.low ? 'below the printed range' : '');
  let chart = '';
  if (pts.length > 1) {
    let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo || Math.abs(hi) || 1) * 0.15; lo -= pad; hi += pad;
    const x = (i) => L + (t.at(-1) === t[0] ? 0.5 : (t[i] - t[0]) / (t.at(-1) - t[0])) * (W - L - R), y = (v) => T + (hi - v) / (hi - lo) * (H - T - B), f = (n) => n.toFixed(1), nice = (n) => Math.abs(n) >= 20 ? Math.round(n).toLocaleString('en-IN') : n.toFixed(1);
    const lines = last.v.map((_, k) => html`<polyline points="${pts.map((p, i) => `${f(x(i))},${f(y(p.v[k]))}`).join(' ')}"/>${pts.map((p, i) => html`<g><circle class="hit" cx="${f(x(i))}" cy="${f(y(p.v[k]))}" r="14"/><circle cx="${f(x(i))}" cy="${f(y(p.v[k]))}" r="4"/><title>${day(p.date)}: ${show(p)} ${s.unit}</title></g>`)}<text class="end" x="${f(x(pts.length - 1) + 9)}" y="${f(y(last.v[k]) + 5)}">${last.v[k].toLocaleString('en-IN')}</text>`);
    chart = html`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${s.name} from ${day(pts[0].date)} to ${day(last.date)}. The table below has every number."><line x1="${L}" x2="${W - R}" y1="${f(y(all.reduce((a, b) => Math.max(a, b))))}" y2="${f(y(Math.max(...all)))}"/><line x1="${L}" x2="${W - R}" y1="${f(y(Math.min(...all)))}" y2="${f(y(Math.min(...all)))}"/><text x="${L - 6}" y="${f(y(Math.max(...all)) + 4)}" text-anchor="end">${nice(Math.max(...all))}</text><text x="${L - 6}" y="${f(y(Math.min(...all)) + 4)}" text-anchor="end">${nice(Math.min(...all))}</text><text x="${L}" y="${H - 6}">${day(pts[0].date)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${day(last.date)}</text>${lines}</svg>`;
  }
  return html`<section class="number"><h3>${s.name}</h3><p><b class="now">${last.v.length === 1 ? last.v[0].toLocaleString('en-IN') : show(last)}</b> ${s.unit} <small>${day(last.date)}${flag(last) && `, ${flag(last)}`}</small></p>${chart}<details><summary>All ${pts.length === 1 ? 'readings' : `${pts.length} readings`}</summary><table><thead><tr><th>Date</th><th>${s.name}</th><th>Printed range</th></tr></thead><tbody>${[...pts].reverse().map((p) => html`<tr><td>${day(p.date)}</td><td>${show(p)}${flag(p) && html`<br><small>${flag(p)}</small>`}</td><td>${p.low != null && p.high != null ? `${p.low} to ${p.high}` : p.high != null ? `up to ${p.high}` : p.low != null ? `over ${p.low}` : raw('&ndash;')}</td></tr>`)}</tbody></table></details></section>`;
}

const VITAL = [['bp', 'Blood pressure', 'mmHg'], ['weight', 'Weight', 'kg'], ['sugar', 'Sugar, taken at the clinic', 'mg/dL'], ['pulse', 'Pulse', '/min'], ['spo2', 'Oxygen', '%'], ['temp', 'Temperature', '°F']];
/** Joins vitals and report values into one list per measurement. Different units are never drawn on one line. */
export function collect(vitals, results) {
  const out = [];
  for (const [k, name, unit] of VITAL) { const by = new Map(); for (const r of vitals) if (r.vitals?.[k]) by.set(r.date, { date: r.date, v: String(r.vitals[k]).split('/').map(Number) }); if (by.size) out.push({ name, unit, points: [...by.values()].sort((a, b) => a.date < b.date ? -1 : 1) }); }
  const g = new Map(); for (const r of results) { const id = `${r.test.toLowerCase()}|${r.unit.toLowerCase()}`; if (!g.has(id)) g.set(id, { name: r.test, unit: r.unit, points: [] }); g.get(id).points.push({ date: r.date, v: [r.value], low: r.low, high: r.high }); }
  for (const s of g.values()) { s.points.sort((a, b) => a.date < b.date ? -1 : 1); out.push(s); }
  return out;
}
