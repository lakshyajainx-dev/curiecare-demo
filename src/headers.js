export const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000',
};
/** Reading a report on the device needs WebAssembly. Only the upload page and the reader's own files may use it. */
export const READER = '/vendor/.*|/patients/[^/]+/files/new';
export const READER_CSP = HEADERS['Content-Security-Policy'].replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'");
/** Free, open-source reader files, copied from their packages. */
export const VENDOR = [
  ['tesseract.js/dist', 'tesseract', ['tesseract.esm.min.js', 'worker.min.js']],
  ['tesseract.js-core', 'core', ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']],
  ['@tesseract.js-data/eng/4.0.0_best_int', 'lang', ['eng.traineddata.gz']],
  ['pdfjs-dist/build', 'pdf', ['pdf.min.mjs', 'pdf.worker.min.mjs']],
];
