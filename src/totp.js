// Sign-in codes from an authenticator app (RFC 6238: SHA-1, 6 digits, 30 seconds), as every free authenticator app expects.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const base32 = (buf) => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += A[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; };
export const newSecret = () => randomBytes(20);
export const stepNow = (ms = Date.now()) => Math.floor(ms / 30_000);
export function codeAt(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', secret).update(msg).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** Returns the time step the code belongs to, or null. A step at or before `last` was already used and is refused. */
export function verify(secret, typed, last = 0, now = stepNow()) {
  const code = String(typed ?? '').replace(/\D/g, ''); if (code.length !== 6) return null;
  for (const step of [now, now - 1, now + 1]) if (step > last && timingSafeEqual(Buffer.from(code), Buffer.from(codeAt(secret, step)))) return step;
  return null;
}
export const uri = (secret, login) => `otpauth://totp/CurieCare:${encodeURIComponent(login)}?secret=${base32(secret)}&issuer=CurieCare`;
