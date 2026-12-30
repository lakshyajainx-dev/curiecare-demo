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
