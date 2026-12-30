// Uploaded files and sign-in secrets are encrypted before they reach the database (AES-256-GCM).
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Stop } from './core.js';

export const MAX_FILE = 4_000_000, CLINIC_ROOM = 60_000_000, PERSON_ROOM = 15_000_000, ALL_ROOM = 350_000_000;
const key = () => { const k = Buffer.from(process.env.DATA_KEY ?? '', 'base64'); if (k.length !== 32) throw new Stop('Files and sign-in codes are not set up on this server yet.', 503); return k; };

/** `about` ties the sealed bytes to one record, so they cannot be moved to another. */
export function seal(data, about) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv).setAAD(Buffer.from(about)), body = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
export function unseal(sealed, about) {
  const s = Buffer.from(sealed), d = createDecipheriv('aes-256-gcm', key(), s.subarray(0, 12)).setAAD(Buffer.from(about)).setAuthTag(s.subarray(12, 28));
  return Buffer.concat([d.update(s.subarray(28)), d.final()]);
}

/** Decides what a file is from its first bytes. The name and type the browser claims are ignored. */
export function sniff(b) {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/** Reads a form that carries a file. Files become { filename, data }. */
export function multipart(body, type) {
  const b = type.match(/boundary=(?:"([^"]+)"|([^;]+))/i), out = Object.create(null); if (!b) throw new Stop('Could not read that request.');
  const mark = Buffer.from(`--${b[1] ?? b[2]}`), gap = Buffer.from('\r\n\r\n');
  for (let at = body.indexOf(mark); at !== -1;) {
    const next = body.indexOf(mark, at + mark.length); if (next === -1) break;
    const part = body.subarray(at + mark.length + 2, next - 2), cut = part.indexOf(gap); at = next; if (cut === -1) continue;
    const head = part.subarray(0, cut).toString('utf8'), name = head.match(/name="([^"]*)"/)?.[1], filename = head.match(/filename="([^"]*)"/)?.[1]; if (name === undefined) continue;
    const v = filename === undefined ? part.subarray(cut + 4).toString('utf8') : { filename, data: Buffer.from(part.subarray(cut + 4)) };
    out[name] = name in out ? [].concat(out[name], v) : v;
  }
  return out;
}
