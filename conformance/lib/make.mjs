// Builds what the cases hand to an implementation: identities, Originals, a
// made-up Bitcoin, and the evidence that holds them. Numbers in comments are
// rules of spec/originals.md. Keys come from fixed seeds, so a run can be
// repeated, and are worth nothing. Nothing here touches a network.
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { base58, base64urlnopad } from '@scure/base';
import { cbor, concat, digest, jcs, key, mh, pqKey, utf8 } from '../../vectors/tools/lib.mjs';

export { cbor, concat, digest, jcs, mh, utf8, base58, base64urlnopad };
export const METHOD = 'og:1.0-draft.4';
/** base58btc of any length: the library stops at the lengths that keys and hashes have. */
export const longBase58 = (b) => { let n = BigInt('0x' + Buffer.from(b).toString('hex')), s = ''; for (; n; n /= 58n) s = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n % 58n)] + s; return '1'.repeat(b.findIndex((x) => x)) + s; };
export const clone = (v) => JSON.parse(JSON.stringify(v));
export const text = (b) => new TextDecoder().decode(b);
export const fingerprint = (v) => mh(utf8(jcs(v)));

// ---------- keys and proofs (4.3, 12.4) ----------
let labels = 0;
export const edKey = (name = 'key') => key(`draft 4 ${name} ${labels++}`);
export const mlKey = (name = 'pq') => pqKey(`draft 4 ${name} ${labels++}`);
export const SUITE = { ed: 'eddsa-jcs-2022', pq: 'mldsa44-jcs-2024' };
export const signedBytes = (options, entry) => concat(sha256(utf8(jcs(options))), sha256(utf8(jcs(entry))));
/** One proof. `change` edits its options before they are signed. */
export function prove(k, entry, verificationMethod, change = {}) {
  const options = { type: 'DataIntegrityProof', cryptosuite: k.pq ? SUITE.pq : SUITE.ed, verificationMethod, proofPurpose: 'assertionMethod', ...change };
  const bytes = signedBytes(options, entry);
  const proofValue = k.pq ? 'u' + base64urlnopad.encode(ml_dsa44.sign(bytes, k.secret, { extraEntropy: false })) : 'z' + base58.encode(ed25519.sign(bytes, k.secret));
  return { ...options, proofValue };
}
/** The same proof with one bit of its signature changed. */
export function spoil(proof) {
  const [head, coder] = proof.proofValue[0] === 'z' ? ['z', base58] : ['u', base64urlnopad];
  const b = coder.decode(proof.proofValue.slice(1)); b[40] ^= 1;
  return { ...proof, proofValue: head + coder.encode(b) };
}

// ---------- time ----------
const clock = (start) => { let t = Date.parse(start); return () => new Date((t += 1000)).toISOString().replace('.000Z', 'Z'); };
const identityTime = clock('2026-01-01T00:00:00Z');
export const entryTime = clock('2026-02-01T00:00:00Z');

// ---------- a log entry's two hashes (3.5, 3.6); did:webvh makes them the same way ----------
function first(draft, sign) {
  const scid = fingerprint({ ...draft, versionId: '{SCID}' });
  const e = JSON.parse(JSON.stringify(draft).replaceAll('{SCID}', scid));
  return { scid, entry: finish(e, scid, 1, sign) };
}
export function finish(body, before, number, sign) {
  const bare = { ...body, versionId: before };
  const e = { ...bare, versionId: `${number}-${fingerprint(bare)}` };
  return { ...e, proof: sign(e) };
}

// ---------- identities (part 4) ----------
const CONTEXT = ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'];
const freshKeys = () => ({ 'key-1': edKey('author'), 'pq-1': mlKey('author') });
/** A DID document listing `keys`, a map from fragment to key. */
export const didDocument = (did, keys, extra = {}) => ({
  '@context': CONTEXT, id: did,
  verificationMethod: Object.entries(keys).map(([f, k]) => ({ id: `${did}#${f}`, type: 'Multikey', controller: did, publicKeyMultibase: k.multikey })),
  assertionMethod: Object.keys(keys).map((f) => `${did}#${f}`), ...extra,
});
class Identity {
  /** The two proofs an entry needs, by the keys this identity lists now. */
  sign = (entry) => Object.entries(this.keys).filter(([, k]) => this.signers.includes(k)).map(([f, k]) => prove(k, entry, `${this.address}#${f}`));
  use(keys) { this.keys = keys; const all = Object.values(keys); this.signers = [all.find((k) => !k.pq), all.find((k) => k.pq)]; }
  get ed() { return this.signers[0]; }
  get pq() { return this.signers[1]; }
  /** The id of a key this identity lists. */
  id(k) { return `${this.address}#${Object.keys(this.keys).find((f) => this.keys[f] === k)}`; }
}

/** A website identity: a did:webvh 1.0 log. */
export class Website extends Identity {
  kind = 'website';
  constructor({ keys = freshKeys(), domain = `a${labels}.example`, document = (d) => d, parameters = {}, update = edKey('update'), witnesses = 0 } = {}) {
    super();
    this.update = update; this.use(keys); this.witnesses = Array.from({ length: witnesses }, () => edKey('witness'));
    const id = `did:webvh:{SCID}:${domain}`;
    const { scid, entry } = first({
      versionId: '{SCID}', versionTime: identityTime(),
      parameters: { method: 'did:webvh:1.0', scid: '{SCID}', updateKeys: [this.update.multikey], portable: true, ...(witnesses ? { witness: { threshold: witnesses, witnesses: this.witnesses.map((k) => ({ id: `did:key:${k.multikey}` })) } } : {}), ...parameters },
      state: document(didDocument(id, keys)),
    }, (e) => this.seal(e));
    this.scid = scid; this.entries = [entry]; this.did = entry.state.id;
  }
  seal(e, k = this.update) { const vm = `did:key:${k.multikey}#${k.multikey}`; return [prove(k, e, vm, { created: e.versionTime })]; }
  /** The approvals of every version, as did-witness.json holds them. */
  witnessFile() { return this.entries.map(({ versionId, versionTime }) => ({ versionId, proof: this.witnesses.map((k) => prove(k, { versionId }, `did:key:${k.multikey}#${k.multikey}`, { created: versionTime })) })); }
  get address() { return this.entries?.at(-1).state.id ?? `did:webvh:${this.scid}`; }
  get versionId() { return this.entries.at(-1).versionId; }
  at(n) { return this.entries[n - 1].versionId; }
  /** The log through version `to`, or all of it. */
  log(to) { return utf8(this.entries.slice(0, to).map((e) => jcs(e) + '\n').join('')); }
  add(state, parameters = {}, seal = (e) => this.seal(e)) {
    const last = this.entries.at(-1);
    this.entries.push(finish({ versionTime: identityTime(), parameters, state }, last.versionId, this.entries.length + 1, seal));
    return this;
  }
  /** A new version listing exactly these keys. */
  list(keys, extra) { const did = this.address; this.use(keys); return this.add(didDocument(did, keys, extra)); }
  /** New keys in place of both, or of one: 'ed' or 'pq'. */
  replace(which = 'both') {
    const n = this.entries.length + 1;
    return this.list({ ...(which === 'pq' ? { 'key-1': this.ed } : { [`key-${n}`]: edKey('author') }), ...(which === 'ed' ? { 'pq-1': this.pq } : { [`pq-${n}`]: mlKey('author') }) });
  }
  move(domain) { const from = this.address; return this.add(didDocument(`did:webvh:${this.scid}:${domain}`, this.keys, { alsoKnownAs: [from] })); }
  end() { return this.add(clone(this.entries.at(-1).state), { deactivated: true }); }
  /** Another history of this identity that shares its first `n` versions. */
  fork(n) { const other = Object.create(Website.prototype, Object.getOwnPropertyDescriptors(this)); other.entries = this.entries.slice(0, n); other.sign = (e) => Object.entries(other.keys).filter(([, k]) => other.signers.includes(k)).map(([f, k]) => prove(k, e, `${other.address}#${f}`)); return other; }
}

// ---------- Bitcoin (part 8, 12.1) ----------
const NETWORK = { main: '', signet: 'sig:', testnet: 'test:', regtest: 'reg:' };
let sats = 1_000_000_000;
export const freshSat = (network = 'main') => `did:btco:${NETWORK[network]}${(sats += 1000)}`;
export const before = (a, b) => a.block - b.block || a.tx - b.tx || a.index - b.index;
/** A made-up chain: a list of inscriptions, each on one sat, in chain order. */
export class Chain {
  constructor() { this.inscriptions = []; this.block = 800_000; }
  /** Any inscription. Each goes in a block of its own unless `at` says where. */
  put(sat, fields, at = {}) {
    const block = at.block ?? (this.block += 1); this.block = Math.max(this.block, block);
    const i = { sat, block, tx: at.tx ?? 1, index: at.index ?? 0, metaprotocol: null, contentType: null, metadata: null, body: null, others: [], ...fields };
    this.inscriptions.push(i); return i;
  }
  /** An Originals inscription (12.1). `fields` replaces any part of it. */
  inscribe(sat, entries, { body, fields = {}, ...at } = {}) {
    const type = body ? entries.at(-1).state.resource.mediaType : null;
    return this.put(sat, { metaprotocol: 'og', metadata: cbor({ entries: clone(entries) }), body: body ?? null, contentType: type, ...fields }, at);
  }
  /** What a reader learned from Bitcoin. `searched`: it looked for every Originals inscription through the tip (8.5). */
  read({ tip = this.block + 5, unread = [], searched = true, through = tip } = {}) {
    const holders = Object.fromEntries([...new Set(this.inscriptions.map((i) => i.sat))].map((s) => [s, `holder of ${s}`]));
    return { tip, index: 'made-up index', searched, unread, holders, inscriptions: this.inscriptions.filter((i) => i.block <= through && !unread.includes(i.sat)).sort(before) };
  }
}

/** A Bitcoin identity: each version is an inscription on its own sat (4.1). */
export class Bitcoin extends Identity {
  kind = 'bitcoin';
  constructor(chain, { network = 'main', keys = freshKeys(), at, sat = freshSat(network) } = {}) { super(); this.chain = chain; this.did = this.address = sat; this.versions = []; this.list(keys, at); }
  get versionId() { return this.versions.at(-1); }
  at(n) { return this.versions[n - 1]; }
  write(doc, at) {
    const i = this.chain.put(this.did, { metadata: cbor(doc) }, at);
    this.versions.push(`${this.did}/${this.chain.inscriptions.filter((x) => x.sat === this.did && before(x, i) < 0).length}`);
    return this;
  }
  list(keys, at) { this.use(keys); return this.write(didDocument(this.did, keys), at); }
  replace(at) { const n = this.versions.length + 1; return this.list({ [`key-${n}`]: edKey('author'), [`pq-${n}`]: mlKey('author') }, at); }
  end(at) { return this.write({ ...didDocument(this.did, this.keys), deactivated: true }, at); }
}

// ---------- an Original's log (part 3) ----------
export const resource = (file, mediaType = 'text/plain') => ({ mediaType, size: file.length, digest: digest(file) });
export class Original {
  /** `state` adds members, `body` edits the entry before it is hashed, `proofs` replaces how it is signed, `after` edits the finished entry. */
  constructor(author, { file = utf8('Harbor at dawn'), mediaType = 'text/plain', state = {}, time = entryTime(), body = (e) => e, proofs = author.sign, after = (e) => e } = {}) {
    this.author = author;
    const draft = clone({
      versionId: '{SCID}', versionTime: time, parameters: { method: METHOD, scid: '{SCID}' },
      state: { id: 'did:og:{SCID}', author: { did: author.did, versionId: author.versionId }, name: 'Harbor at dawn', resource: resource(file, mediaType), ...state },
    });
    const { scid, entry } = first(body(draft) ?? draft, proofs);
    this.scid = scid; this.id = `did:og:${scid}`; this.entries = [after(entry) ?? entry];
  }
  get last() { return this.entries.at(-1); }
  /** One more entry. `change` edits a copy of the state; `after` as above; `push: false` leaves the log alone. */
  add(change = () => {}, { parent = this.last, by = this.author, end = false, time = entryTime(), body = (e) => e, proofs = by.sign, after = (e) => e, push = true } = {}) {
    const state = clone(parent.state); state.author = { did: state.author.did, versionId: by.versionId };
    change(state);
    const draft = clone({ versionTime: time, parameters: end ? { deactivated: true } : {}, state });
    const e = finish(body(draft) ?? draft, parent.versionId, Number(parent.versionId.split('-')[0]) + 1, proofs);
    const done = after(e) ?? e;
    if (push) this.entries.push(done);
    return done;
  }
  rename(name, options) { return this.add((s) => { s.name = name; }, options); }
  file(bytes, options, mediaType) { return this.add((s) => { s.resource = resource(bytes, mediaType ?? s.resource.mediaType); }, options); }
  sat(sat, options) { return this.add((s) => { s.btc = sat; }, options); }
  end(options) { return this.add(() => {}, { end: true, ...options }); }
}
/** The bytes of a did.jsonl. A text stands for a line written by hand. */
export const logBytes = (entries) => utf8(entries.map((e) => (typeof e === 'string' ? e : jcs(e)) + '\n').join(''));

// ---------- what a reader is given (9.5) ----------
/**
 * The evidence for one check. `log` is the copy that is judged; or `file` is a
 * file that may carry one. `copies` are other logs the reader holds.
 */
export function evidence(o, { log = o.entries, file, copies = [], identities, files = [], bitcoin = null, sale = null } = {}) {
  const bytes = (l) => (l instanceof Uint8Array ? l : logBytes(l));
  identities ??= o.author.kind === 'website' ? [o.author] : [];
  return { ...(file ? { file } : { log: bytes(log) }), copies: copies.map(bytes), identities: identities.map((i) => (i instanceof Uint8Array ? i : i.log())), files, bitcoin, sale };
}

// ---------- the log block (12.6) ----------
export const BEGIN = '=====BEGIN ORIGINAL=====', END = '=====END ORIGINAL=====';
export const COMMENT = ['text/html', 'text/markdown', 'image/svg+xml'], PLAIN = ['image/png', 'image/jpeg', 'image/gif', 'text/plain'];
export const entryLine = (e) => jcs(e)
  .replace(/[^\x20-\x7e]|[<>]/g, (c) => [...c].flatMap((x) => [...Array(x.length).keys()].map((i) => '\\u' + x.charCodeAt(i).toString(16).padStart(4, '0'))).join(''))
  .replaceAll('--', '-\\u002d');
/** A file with its log block. `lines` edits the block's lines, `head` and `eol` what stands around them. */
export function carry(file, entries, { comment = false, lines = (x) => x, head = '\n', eol = '\n', tail = '' } = {}) {
  const all = [...(comment ? ['<!--'] : []), BEGIN, ...entries.map((e) => (typeof e === 'string' ? e : entryLine(e))), END, ...(comment ? ['-->'] : [])];
  return concat(file, utf8(head + lines(all).map((l) => l + eol).join('') + tail));
}
