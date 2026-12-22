// The case registry and the checks every report must meet.
//
// A case belongs to one row of the matrix in section 12. A row can have more
// than one case; it passes only when all of them do. Expected results come
// from the matrix and the rules, never from an implementation's output.
import { jcs, digest } from './world.mjs';

export const cases = [];
/** `needs` is the adapter method the case calls: `verify` unless stated. */
export const row = (id, title, run, { needs = ['verify'], also = [] } = {}) => cases.push({ id, title, run, needs: [needs].flat(), also });

// ---------- P14.25: the closed lists ----------
export const AXES = {
  outcome: ['verified', 'incomplete', 'invalid', 'unsupported'], binding: ['bound', 'unbound'],
  history: ['valid', 'limit-exceeded', 'invalid'], identity: ['complete', 'incomplete', 'failed'],
  authority: ['current', 'historical'], state: ['current', 'valid-as-of', 'historical-checkpoint', 'conflict', 'none'],
  lifecycle: ['active', 'deactivated'], availability: ['complete', 'partial', 'none'],
  offline: ['self-contained', 'needs-external'], bitcoin: ['not-anchored', 'anchored', 'undetermined', 'missing-evidence', 'not-read'],
};
export const CODE_RULES = {
  'target-missing': ['P3.2'], 'resource-missing': ['P7.4'], 'resource-mismatch': ['P7.4'], 'signer-history-missing': ['P5.6'],
  'signer-version-missing': ['P7.8'], 'proof-unchecked': ['P7.19'], 'entry-rejected': null, 'anchoring-sat-not-read': ['P7.14', 'P9.17', 'P9.10'],
  'signer-sat-not-read': ['P9.35'], 'inscription-unverifiable': ['P9.15'], 'publication-waiting': ['P9.36'], 'input-unusable': ['P7.17'],
  'insufficient-depth': ['P7.22'], 'signer-sat-with-holder': ['P5.13'],
};
const CODES = Object.keys(CODE_RULES);
const EXTERNAL = new Set(['resource-missing', 'resource-mismatch', 'signer-history-missing', 'signer-version-missing', 'anchoring-sat-not-read', 'signer-sat-not-read']);
const cmp = (a = '', b = '') => { const x = [...a], y = [...b]; for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i].codePointAt(0) - y[i].codePointAt(0); return x.length - y.length; };
const members = (o, required, optional = []) => { const k = Object.keys(o ?? {}); return required.every((m) => k.includes(m)) && k.every((m) => required.includes(m) || optional.includes(m)); };

/** Everything wrong with a report's form and its derived members (P7.18–P7.22, P14.25). */
export function reportProblems(r, evidence) {
  const out = [];
  const say = (rule, text) => out.push(`${rule}: ${text}`);
  if (!r || typeof r !== 'object') return ['P14.25: no report'];
  if (!members(r, ['type', 'profile', 'original', 'checkpoint', 'evidence', 'axes', 'entries', 'signers', 'diagnostics'], ['bitcoin'])) say('P14.25', `report members ${Object.keys(r)}`);
  if (r.type !== 'OriginalsVerificationReport' || r.profile !== 'og:1.0-draft.1') say('P14.25', 'type or profile');
  const wanted = evidence.inputs.map(({ kind, source, bytes }) => ({ kind, source, digest: digest(bytes) }));
  const set = (xs) => xs.map((x) => jcs(x)).sort().join();
  if (set(r.evidence?.inputs ?? []) !== set(wanted)) say('P7.17', 'evidence.inputs does not identify every input by kind, source and digest');
  if (jcs(r.evidence?.tip ?? null) !== jcs(evidence.tip) || (r.evidence?.network ?? null) !== evidence.network) say('P7.17', 'evidence does not state the network and tip');
  const a = r.axes ?? {};
  if (a.outcome === 'unsupported') {
    if (jcs(a) !== '{"outcome":"unsupported"}' || r.entries.length || r.signers.length || r.diagnostics.length || r.bitcoin || r.original !== null || r.checkpoint !== null) say('P14.25', 'an unsupported report holds more than its outcome');
    return out;
  }
  if (!members(a, Object.keys(AXES))) say('P7.18', `axes ${Object.keys(a)}`);
  for (const [k, v] of Object.entries(a)) if (AXES[k] && !AXES[k].includes(v)) say('P7.18', `${k} is ${v}`);
  const invalid = a.history === 'invalid' || a.binding === 'unbound' || a.identity === 'failed';
  const targetMissing = r.diagnostics.some((d) => d.code === 'target-missing');
  const incomplete = a.identity === 'incomplete' || ['missing-evidence', 'undetermined'].includes(a.bitcoin) || (a.state === 'none' && targetMissing);
  const outcome = invalid ? 'invalid' : incomplete ? 'incomplete' : 'verified';
  if (a.outcome !== outcome) say('P7.18', `outcome is ${a.outcome}, and the other axes make it ${outcome}`);
  if ((r.checkpoint === null) !== (a.state === 'none')) say('P14.25', `checkpoint ${r.checkpoint} with state ${a.state}`);
  if ((a.bitcoin === 'anchored') !== ('bitcoin' in r)) say('P14.25', 'the bitcoin member is present exactly when bitcoin is anchored');
  if (a.offline !== (r.diagnostics.some((d) => EXTERNAL.has(d.code)) ? 'needs-external' : 'self-contained')) say('P7.21', `offline is ${a.offline}, against its diagnostics`);
  if (a.state === 'none' && !r.checkpoint && a.availability !== 'complete') say('P7.18', 'availability with no checkpoint');
  for (const e of r.entries) {
    const L = `entry ${String(e.versionId).slice(0, 12)}`;
    if (e.status === 'accepted') {
      if (!members(e, ['versionId', 'status', 'authority', 'endorsed', 'ordering'], ['block'])) say('P14.25', `${L} members ${Object.keys(e)}`);
      if (!['current-key', 'key-removed-since', 'did-deactivated-since'].includes(e.authority)) say('P7.19', `${L} authority ${e.authority}`);
      if (!['claimed', 'existed-by-block', 'chain-ordered'].includes(e.ordering)) say('P7.19', `${L} ordering ${e.ordering}`);
      if (('block' in e) !== (e.ordering !== 'claimed')) say('P14.25', `${L} block`);
    } else if (e.status === 'rejected') { if (!members(e, ['versionId', 'status', 'rule'])) say('P14.25', `${L} members ${Object.keys(e)}`); }
    else if (!['unchecked', 'unverifiable', 'waiting', 'ignored', 'conflicting'].includes(e.status)) say('P7.19', `${L} status ${e.status}`);
    else if (!members(e, ['versionId', 'status'])) say('P14.25', `${L} members ${Object.keys(e)}`);
  }
  const ds = r.diagnostics;
  for (const d of ds) {
    if (!members(d, ['code', 'rule', 'item', 'reason'])) say('P14.25', `diagnostic members ${Object.keys(d)}`);
    if (!(d.code in CODE_RULES)) say('P14.25', `diagnostic code ${d.code}`);
    else if (CODE_RULES[d.code] && !CODE_RULES[d.code].includes(d.rule)) say('P14.25', `${d.code} carries rule ${d.rule}`);
  }
  for (let i = 1; i < ds.length; i++) {
    const [x, y] = [ds[i - 1], ds[i]];
    const c = CODES.indexOf(x.code) - CODES.indexOf(y.code) || cmp(x.item?.id, y.item?.id) || cmp(x.item?.versionId, y.item?.versionId);
    if (c > 0) say('P14.25', `diagnostics out of order at ${y.code}`);
    if (c === 0) say('P14.25', `two diagnostics for one code and item: ${y.code}`);
  }
  const has = (code, id) => ds.some((d) => d.code === code && d.item?.id === id);
  for (const e of r.entries) {
    if (e.status === 'rejected' && !has('entry-rejected', e.versionId)) say('P14.25', 'a rejected entry has no entry-rejected diagnostic');
    if (e.status === 'unchecked' && !has('proof-unchecked', e.versionId)) say('P14.25', 'an unchecked entry has no proof-unchecked diagnostic');
  }
  for (const s of r.signers) if (!members(s, ['did', 'role', 'latestVersionId', 'source', 'freshness'], ['obtained'])) say('P14.25', `signer members ${Object.keys(s)}`);
  if (r.bitcoin && !members(r.bitcoin, ['sat', 'holder', 'conflictingAnchors', 'undecidedEarlierAnchors', 'unverifiable', 'waiting'])) say('P14.25', `bitcoin members ${Object.keys(r.bitcoin)}`);
  if (r.bitcoin && !members(r.bitcoin.holder, ['address', 'outpoint', 'uniqueness'])) say('P14.25', 'holder members');
  return out;
}

/** Two reports are the same when equal as JSON values, ignoring each diagnostic's `reason` (P14.25). */
export const sameReport = (a, b) => {
  const strip = (r) => jcs({ ...r, diagnostics: (r.diagnostics ?? []).map(({ reason, ...d }) => d) });
  return strip(a) === strip(b);
};
const withoutInputs = (r) => ({ ...r, evidence: { ...r.evidence, inputs: [] } });
export const sameResult = (a, b) => sameReport(withoutInputs(a), withoutInputs(b));

// ---------- What a case is given ----------
export class T {
  constructor(adapter) { this.adapter = adapter; this.failures = []; this.checks = 0; this.form = []; this.wrongRules = []; }
  ok(condition, message) { this.checks++; if (!condition) this.failures.push(message); return !!condition; }
  equal(actual, expected, what) { return this.ok(jcs(actual ?? null) === jcs(expected ?? null), `${what}: got ${short(actual)}, expected ${short(expected)}`); }
  async report(evidence) {
    const r = await this.adapter.verify(evidence);
    this.reports = (this.reports ?? 0) + 1;
    for (const p of reportProblems(r, evidence)) this.form.push(p);
    return r;
  }
  axes(r, expected, what = 'report') { for (const [k, v] of Object.entries(expected)) this.ok([v].flat().includes(r.axes?.[k]), `${what}: ${k} is ${r.axes?.[k]}, expected ${[v].flat().join(' or ')}`); }
  label(r, entry) { return r.entries?.find((e) => e.versionId === (entry.versionId ?? entry)); }
  status(r, entry, status, what = `entry ${(entry.versionId ?? entry).split('-')[0]}`) { return this.ok(this.label(r, entry)?.status === status, `${what} is ${this.label(r, entry)?.status ?? 'not listed'}, expected ${status}`); }
  /** The one diagnostic with this code and item. */
  diagnostic(r, code, item, rule) {
    const d = r.diagnostics?.filter((x) => x.code === code && (!item || jcs(x.item) === jcs(item))) ?? [];
    this.ok(d.length === 1, `expected one ${code} diagnostic${item ? ` for ${short(item)}` : ''}, got ${d.length} (${(r.diagnostics ?? []).map((x) => x.code).join(', ') || 'none'})`);
    if (rule && d[0]) this.ok(d[0].rule === rule, `${code} carries rule ${d[0].rule}, expected ${rule}`);
    return d[0];
  }
  noDiagnostic(r, code) { this.ok(!r.diagnostics?.some((d) => d.code === code), `unexpected ${code} diagnostic`); }
  /** The control beside a rejection: the same builder without the fault verifies. */
  verified(r, what = 'the unbroken control') { return this.ok(r.axes?.outcome === 'verified', `${what} is ${r.axes?.outcome}, expected verified (${rejections(r)})`); }
  /** An entry of a copy that must be rejected: never accepted, and the outcome is invalid. */
  rejected(r, entry, { rules, identity } = {}, what = 'the broken entry') {
    const label = entry && this.label(r, entry);
    this.ok(label?.status !== 'accepted', `${what} was accepted`);
    if (label) this.ok(label.status === 'rejected', `${what} is ${label.status}, expected rejected`);
    this.ok(r.axes?.outcome === 'invalid', `${what}: outcome is ${r.axes?.outcome}, expected invalid`);
    if (identity) this.ok(r.axes?.identity === 'failed', `${what}: identity is ${r.axes?.identity}, expected failed`);
    if (rules && label?.rule && ![rules].flat().includes(label.rule)) this.wrongRules.push(`${what}: named ${label.rule}, the matrix cites ${[rules].flat().join(', ')}`);
  }
}
const rejections = (r) => (r.diagnostics ?? []).map((d) => `${d.code} ${d.rule}: ${d.reason}`).join('; ').slice(0, 300) || 'no diagnostics';
const short = (v) => { const s = typeof v === 'string' ? v : jcs(v ?? null); return s.length > 140 ? s.slice(0, 137) + '…' : s; };
