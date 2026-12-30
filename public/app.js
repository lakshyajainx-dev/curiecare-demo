// Everything works without this file. It adds shortcuts, a safety copy of unfinished prescriptions and small conveniences.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
if (new URLSearchParams(location.search).has('out')) sessionStorage.clear();
for (const f of $$('form[data-auto]')) f.addEventListener('change', () => f.requestSubmit());
document.addEventListener('submit', (e) => {
  const f = e.target; if (f.dataset.ask && !confirm(f.dataset.ask)) return e.preventDefault();
  if (f.method === 'post') setTimeout(() => { for (const b of $$('button', f)) b.disabled = true; });
});
addEventListener('pageshow', (e) => { if (e.persisted) for (const b of $$('button')) b.disabled = false; });
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-print]')) print();
  const c = e.target.closest('[data-copy]');
  if (c) { const i = document.getElementById(c.dataset.copy); i.select(); try { await navigator.clipboard.writeText(i.value); c.textContent = 'Copied'; } catch { c.textContent = 'Press copy on your keyboard'; } }
});

const w = $('#write');
if (w) {
  const rows = $$('.medrow', w), add = $('#addmed'), known = JSON.parse(w.dataset.known), KEY = `draft:${w.dataset.draft}`;
  const get = (r, n) => $(`[name=${n}]`, r), show = () => { const last = rows.findLastIndex((r) => get(r, 'm_name').value); rows.forEach((r, i) => { r.hidden = i > Math.max(last + 1, shown); }); add.hidden = rows.every((r) => !r.hidden); };
  let shown = 0; show();
  w.addEventListener('fill', show);
  add.addEventListener('click', () => { shown = rows.findIndex((r) => r.hidden); show(); get(rows[shown], 'm_name').focus(); });
  // Picking a medicine fills in how this doctor last wrote it.
  w.addEventListener('change', (e) => {
    if (e.target.name === 'm_name') { const r = e.target.closest('.medrow'), k = known[e.target.value]; if (k && !get(r, 'm_days').value) for (const f of ['dose', 'freq', 'food', 'days', 'note']) get(r, `m_${f}`).value = k[f] || ''; show(); }
    if (e.target.name === 'confirm') return;
    const seen = $('.warnings', w); if (seen && e.target.name?.startsWith('m_')) $('[name=confirm]', w).checked = false;
  });
  const save = () => sessionStorage.setItem(KEY, JSON.stringify([...new FormData(w)].filter(([k]) => !['id', 'confirm', 'seen', 'replaces'].includes(k))));
  w.addEventListener('input', save);
  if ('empty' in w.dataset) try {
    const d = JSON.parse(sessionStorage.getItem(KEY)); if (d) { const seen = {}; for (const [k, v] of d) { const i = seen[k] = (seen[k] ?? -1) + 1, el = $$(`[name=${k}]`, w)[i]; if (el) el.value = v; } show(); }
  } catch { /* no usable draft */ }
}
if (new URLSearchParams(location.search).has('new')) { for (const k of Object.keys(sessionStorage)) if (k.startsWith('draft:')) sessionStorage.removeItem(k); history.replaceState(null, '', location.pathname); }

// Shorthand: fills only what is still empty, and lists what it could not place.
const quick = $('#quick');
if (quick && w) {
  quick.hidden = false;
  $('#fill').addEventListener('click', async () => {
    const { readNote } = await import('/quick.js'), o = readNote($('#note').value), left = [...o.left], box = (n) => $(`[name=${n}]`, w);
    const put = (n, v, label) => { if (!v) return; const el = box(n); if (!el.value) el.value = v; else if (el.value !== String(v)) left.push(`${label}: ${v} (there is already something in this box)`); };
    for (const [k, l] of [['complaints', 'Complaints'], ['diagnosis', 'Diagnosis'], ['tests', 'Tests'], ['advice', 'Advice']]) put(k, o[k], l);
    for (const [k, v] of Object.entries(o.vitals)) put(k, v, k);
    if (o.followDays) { const d = new Date(Date.now() + 5.5 * 36e5); d.setUTCDate(d.getUTCDate() + o.followDays); put('follow_up', d.toISOString().slice(0, 10), 'Come back on'); }
    const free = $$('.medrow', w).filter((r) => !$('[name=m_name]', r).value);
    o.meds.forEach((m, i) => { const r = free[i]; if (!r) return left.push(m.name); for (const k of ['name', 'dose', 'freq', 'food', 'days', 'note']) $(`[name=m_${k}]`, r).value = m[k]; });
    w.dispatchEvent(new Event('change', { bubbles: true })); w.dispatchEvent(new Event('input', { bubbles: true })); w.dispatchEvent(new Event('fill'));
    const none = o.meds.filter((m) => !m.dose).map((m) => m.name), msg = [left.length && `Not placed: ${left.join(' | ')}.`, none.length && `No dose written for ${none.join(', ')}: fill in “How much”.`].filter(Boolean).join(' ');
    $('#unplaced').textContent = msg || 'Filled in. Check every line before you issue.'; $('#unplaced').className = msg ? 'alert' : '';
  });
}
