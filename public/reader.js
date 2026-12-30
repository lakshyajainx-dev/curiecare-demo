// Upload pages. Makes big photos smaller, and reads numbers from a report on this device. The file is not sent anywhere to be read.
import { agree, readReport } from './labs.js';
const $ = (s, el = document) => el.querySelector(s), say = (t) => { const p = $('#readsay'); if (p) p.textContent = t; };
const draw = async (src, max, grow = false) => { const k = Math.min(grow ? 3 : 1, max / Math.max(src.width, src.height)), c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height); return c; };
const input = $('input[data-shrink]');
input?.addEventListener('change', async () => {
  const f = input.files[0]; say(''); if (!f?.type.startsWith('image/') || f.size < 1_500_000) return;
  try { const c = await draw(await createImageBitmap(f), 2400), b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85)); if (b && b.size < f.size) { const d = new DataTransfer(); d.items.add(new File([b], 'photo.jpg', { type: 'image/jpeg' })); input.files = d.files; } } catch { /* sent as it is; the server checks the size */ }
});

const form = $('#report');
if (form) {
  const rows = [...form.querySelectorAll('.rrow:not(.rhead)')], used = (r) => [...r.children].some((i) => i.value), add = $('#addrow'); let open = 2;
  const show = () => { const last = rows.findLastIndex(used); open = Math.max(open, last + 1); rows.forEach((r, i) => { r.hidden = i > open; }); add.hidden = open >= rows.length - 1; };
  add.addEventListener('click', () => { open += 1; show(); rows[open]?.firstElementChild.focus(); }); show();
  $('#values').addEventListener('input', (e) => { if (e.target.name !== 'checked') $('[name=checked]').checked = false; });
  $('#readbox').hidden = false;
  const ocr = async (images) => {
    const { createWorker } = (await import('/vendor/tesseract/tesseract.esm.min.js')).default; let page = 0;
    const w = await createWorker('eng', 1, { workerPath: '/vendor/tesseract/worker.min.js', corePath: '/vendor/core', langPath: '/vendor/lang', workerBlobURL: false, logger: (m) => m.status === 'recognizing text' && say(`Reading page ${page + 1} of ${images.length}: ${Math.round(m.progress * 100)}%`) });
    // Each picture is read at two sizes. A number is used only if both readings give the same one.
    try { const all = []; for (; page < images.length; page += 1) { const once = async (max) => readReport((await w.recognize(await draw(images[page], max, true))).data.text, { photo: true }); all.push(...agree(await once(2000), await once(3000))); } return all; } finally { await w.terminate(); }
  };
  const pdfFind = async (file) => {
    const pdf = await import('/vendor/pdf/pdf.min.mjs'); pdf.GlobalWorkerOptions.workerSrc = '/vendor/pdf/pdf.worker.min.mjs'; const doc = await pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise, n = Math.min(doc.numPages, 6); let text = ''; const scans = [];
    for (let i = 1; i <= n; i += 1) {
      const p = await doc.getPage(i), items = (await p.getTextContent()).items.filter((x) => x.str?.trim()), lines = [];
      // Words on the same height are one line of the table.
      for (const it of items) { const y = it.transform[5], l = lines.find((q) => Math.abs(q.y - y) < 3); if (l) l.w.push(it); else lines.push({ y, w: [it] }); }
      text += `${lines.sort((a, b) => b.y - a.y).map((l) => l.w.sort((a, b) => a.transform[4] - b.transform[4]).map((x) => x.str).join(' ')).join('\n')}\n`;
      if (items.length < 8) { const v = p.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise; scans.push(c); }
    }
    return [...readReport(text), ...(scans.length ? await ocr(scans) : [])].filter((v, i, all) => all.findIndex((q) => q.test === v.test) === i);
  };
  $('#readbtn').addEventListener('click', async (e) => {
    const f = input.files[0]; if (!f) return say('Choose the file first.'); e.target.disabled = true; say('Getting ready. The first time downloads the reader, about 6 MB.');
    try {
      const all = f.type === 'application/pdf' ? await pdfFind(f) : await ocr([await createImageBitmap(f)]), found = all.filter((v, i) => all.findIndex((q) => q.test === v.test) === i), free = rows.filter((r) => !used(r));
      found.slice(0, free.length).forEach((v, i) => { const [t, n, u, lo, hi] = free[i].children; t.value = v.test; n.value = v.value ?? ''; u.value = v.unit; lo.value = v.low ?? ''; hi.value = v.high ?? ''; }); $('[name=checked]').checked = false; show();
      const unsure = found.filter((v) => v.value === null).map((v) => v.test);
      say(found.length ? `Found ${found.length} ${found.length === 1 ? 'test' : 'tests'}. ${unsure.length ? `Could not read the result clearly for ${unsure.join(', ')}: type it in. ` : ''}It can misread, and it only knows common tests. Check every number and unit against the report.` : 'No numbers were found. Type them in, or save the file on its own.');
    } catch (err) { console.error(err); say('The file could not be read here. Type the numbers in, or save the file on its own.'); }
    e.target.disabled = false;
  });
}
