// The case registry and the checks a case can make. An expected result comes
// from a rule of spec/originals.md, never from an implementation's output.
import { jcs } from './make.mjs';

export const cases = [];
/** A case for one numbered rule. `needs`: the adapter's functions it calls. */
export const rule = (id, title, run, { needs = ['check'] } = {}) => cases.push({ id, title, run, needs });

export const RESULTS = ['verified', 'incomplete', 'invalid', 'unsupported'];
/** The warnings and notes the rules call for, by the names this suite gives them. */
export const WARNINGS = {
  branches: '5.3', 'copy-not-used': '5.3, 6.3', 'copy-not-counted': 'part 9, step 2', 'copy-fault': 'part 9, steps 2 and 3', 'histories-disagree': '4.5', 'key-removed': '8.4', 'claim-unchecked': '8.5',
  'not-searched': '8.5', 'sat-taken': '8.11', 'sat-unread': 'part 9, step 3', 'test-network': '8.9', ended: '9.4', 'not-on-bitcoin': '8.11',
};
/** What a program that writes must tell the person, by the names this suite gives it. */
export const TELLS = { 'name-a-sat-soon': 'part 10', 'whole-history': '6.1', cost: '8.10', 'public-for-good': '8.10', 'same-output': '8.10' };
const short = (v) => { const s = typeof v === 'string' ? v : v instanceof Uint8Array ? `${v.length} bytes` : jcs(v ?? null); return s.length > 120 ? s.slice(0, 117) + '…' : s; };
const at = (r, path) => path.split('.').reduce((o, k) => o?.[k], r);

export class T {
  constructor(adapter) { this.adapter = adapter; this.failures = []; this.lacks = new Set(); this.checks = 0; this.reports = 0; }
  ok(condition, message) { this.checks++; if (!condition) this.failures.push(message); return !!condition; }
  equal(actual, expected, what) { return this.ok(jcs(actual ?? null) === jcs(expected ?? null), `${what}: got ${short(actual)}, expected ${short(expected)}`); }
  /** One check, and the same evidence in another order, which must give the same result (9.5). */
  async check(ev, call = 'check') {
    const r = await this.one(ev, call);
    const shuffled = { ...ev, copies: [...ev.copies].reverse(), identities: [...ev.identities].reverse(), bitcoin: ev.bitcoin && { ...ev.bitcoin, inscriptions: [...ev.bitcoin.inscriptions].reverse(), unread: [...ev.bitcoin.unread].reverse() } };
    if (ev.copies.length > 1 || ev.identities.length > 1 || ev.bitcoin?.inscriptions.length > 1) {
      const s = await this.one(shuffled, call);
      for (const k of ['result', 'version', 'buyer', 'bitcoin.sat', 'file.status']) if (this.gives(k)) this.ok(jcs(at(r, k) ?? null) === jcs(at(s, k) ?? null), `9.5: ${k} is ${short(at(r, k))}, and ${short(at(s, k))} with the same evidence in another order`);
    }
    return r;
  }
  async one(ev, call = 'check') {
    const r = await this.adapter[call](ev); this.reports++;
    this.ok(r.result === null && !ev.log ? !ev.file || !this.gives('file.log') || r.file?.log === false : RESULTS.includes(r.result), `part 9: the result is ${short(r.result)}`);
    return r;
  }
  gives(path) { const g = this.adapter.gives; return !g || g.includes(path); }
  /** A check of a member of the report. A list of expected values means that any of them will do. A member the adapter does not give is noted, and the case then counts as partly checked. */
  is(r, path, expected, what = '') {
    if (!this.gives(path)) { this.lacks.add(path); return true; }
    const v = at(r, path), want = [expected].flat();
    return this.ok(want.some((w) => jcs(v ?? null) === jcs(w ?? null)), `${what ? `${what}: ` : ''}${path} is ${short(v)}, expected ${want.map(short).join(' or ')}${path === 'result' && r.reason ? ` (${short(r.reason)})` : ''}`);
  }
  /** A check of a member that is a list: the whole list must be the same. */
  list(r, path, expected) { if (!this.gives(path)) this.lacks.add(path); else this.equal(at(r, path), expected, path); }
  warns(r, name, expected = true, what = '') {
    if (!(name in WARNINGS)) throw new Error(`no warning is called ${name}`);
    if (this.adapter.warnings && !this.adapter.warnings.includes(name)) { this.lacks.add(`warning ${name}`); return true; }
    return this.ok((r.warnings ?? []).includes(name) === expected, `${what ? `${what}: ` : ''}${expected ? 'no' : 'an unexpected'} "${name}" warning (${WARNINGS[name]})`);
  }
  /** The same for what a program that writes tells the person. */
  tells(r, name, expected = true) {
    if (!(name in TELLS)) throw new Error(`nothing is called ${name}`);
    if (this.adapter.tells && !this.adapter.tells.includes(name)) { this.lacks.add(`telling ${name}`); return true; }
    return this.ok((r.tells ?? []).includes(name) === expected, `it ${expected ? 'did not tell' : 'told'} the person "${name}" (${TELLS[name]})`);
  }
}
