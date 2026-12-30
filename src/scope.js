// Runs a signed-in person's queries as the restricted database role, with who they are attached.
// The rules themselves are in migrations/002_protect.sql.
import { AsyncLocalStorage } from 'node:async_hooks';
import { isId } from './core.js';

const store = new AsyncLocalStorage();
const NOBODY = { role: 'nobody' };

export const scopeOf = (u) => !u ? NOBODY : u.owner ? { role: 'owner', user: u.id } : !u.member_id ? { role: 'patient', user: u.id }
  : { role: u.role === 'doctor' && u.status === 'verified' ? 'doctor' : 'desk', user: u.id, clinic: u.clinic_id, member: u.member_id };
export const within = (scope, fn) => store.run(scope, fn);

export function guarded(sys) {
  const run = (fn) => {
    const s = store.getStore() ?? NOBODY, id = (v) => { if (v != null && !isId(v)) throw new Error('Bad scope'); return v ?? ''; };
    if (!/^[a-z]+$/.test(s.role)) throw new Error('Bad scope');
    // "local" ends with the transaction, so nothing carries over to the next person using this connection.
    const first = `set local role curiecare_app; set local app.kind='${s.role}'; set local app.uid='${id(s.user)}'; set local app.cid='${id(s.clinic)}'; set local app.mid='${id(s.member)}'`;
    return sys.tx(async (t) => { await t.script(first); return fn(t); });
  };
  return { q: (s, a) => run((t) => t.q(s, a)), one: (s, a) => run((t) => t.one(s, a)), tx: run };
}
