// Builders for conformance cases: signer DIDs, asset logs, a synthetic Bitcoin
// chain and the evidence sets over them (P7.17, P14.25). Everything is made
// from fixed seeds, so a run is reproducible. No private key here is used for
// anything else, and no case touches a network.
import * as zlib from 'node:zlib';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8, hex, concat, jcs, key, proof, genesis, next, zip } from '../../vectors/tools/lib.mjs';
import { createHash } from 'node:crypto';
import { base58 } from '@scure/base';

export { utf8, hex, concat, jcs, key, proof, genesis, next, zip };
/** P14.7's digest encoding, hashed natively because some cases hold hundreds of megabytes. */
export const digest = (b) => 'z' + base58.encode(concat(Uint8Array.of(0x12, 0x20), new Uint8Array(createHash('sha256').update(b).digest())));

const nativeCrc = zlib.crc32, { deflateRawSync } = zlib;

export const PROFILE = 'og:1.0-draft.1';
export const clone = (v) => JSON.parse(JSON.stringify(v));
export const MULTIKEY_CONTEXT = ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'];
export const hash64 = (label) => hex(sha256(utf8('originals-spec conformance: ' + label)));

// ---------- Clocks: signer DID versions first, then asset entries ----------
let signerClock = Date.parse('2026-01-01T00:00:00Z');
let assetClock = Date.parse('2026-02-01T00:00:00Z');
const signerTime = () => new Date((signerClock += 1000)).toISOString().replace('.000Z', 'Z');
export const assetTime = () => new Date((assetClock += 1000)).toISOString().replace('.000Z', 'Z');
let labels = 0;
export const freshKey = (label = 'key') => key(`conformance ${label} ${labels++}`);

// ---------- did:webvh and did:vh signers ----------
export class Signer {
  constructor(method, { domain, keys, portable = true, methodValue, time } = {}) {
    this.method = method;
    this.update = freshKey(`${method} update`);
    this.key = freshKey(`${method} signing`);
    this.keys = keys ?? { 'key-1': this.key };
    if (keys?.['key-1']) this.key = keys['key-1'];
    this.domain = domain ?? `s${labels}.example.com`;
    const id = method === 'vh' ? 'did:vh:{SCID}' : `did:webvh:{SCID}:${this.domain}`;
    const parameters = { method: methodValue ?? `did:${method}:1.0`, scid: '{SCID}', updateKeys: [this.update.multikey] };
    if (method === 'webvh' && portable) parameters.portable = true;
    const g = genesis({ versionId: '{SCID}', versionTime: time ?? signerTime(), parameters, state: this.document(id, this.keys) }, this.sign());
    this.entries = [g.entry];
    this.scid = g.scid;
    this.did = g.entry.state.id;
  }
  sign() {
    const k = this.update;
    return (doc) => proof(k, doc, `did:key:${k.multikey}#${k.multikey}`, { created: doc.versionTime });
  }
  document(id, keys, extra = {}) {
    return {
      '@context': MULTIKEY_CONTEXT, id,
      verificationMethod: Object.entries(keys).map(([f, k]) => ({ id: `${id}#${f}`, type: 'Multikey', controller: id, publicKeyMultibase: k.multikey })),
      assertionMethod: Object.keys(keys).map((f) => `${id}#${f}`),
      ...extra,
    };
  }
  get head() { return this.entries.at(-1); }
  get versionId() { return this.head.versionId; }
  get location() { return this.head.state.id; }
  append(state, parameters = {}) {
    this.entries.push(next(this.head, { versionTime: signerTime(), parameters, state }, this.sign()));
    return this.versionId;
  }
  /** A new version listing exactly these keys. */
  rotate(keys, parameters) {
    this.keys = keys;
    const aka = this.head.state.alsoKnownAs;
    return this.append(this.document(this.location, keys, aka ? { alsoKnownAs: aka } : {}), parameters);
  }
  /** Replace key-1 with a new key, which becomes this signer's current key. */
  replaceKey() {
    this.key = freshKey(`${this.method} replacement`);
    return this.rotate({ 'key-2': this.key });
  }
  /** did:webvh portability: the same SCID and log at another host. */
  move(domain, keys = this.keys) {
    this.keys = keys;
    const id = `did:webvh:${this.scid}:${domain}`;
    return this.append(this.document(id, keys, { alsoKnownAs: [...(this.head.state.alsoKnownAs ?? []), this.location] }));
  }
  deactivate() { return this.append(clone(this.head.state), { deactivated: true }); }
  /** did.jsonl through version `to` (1-based), or all of it. */
  log(to) { return this.entries.slice(0, to).map((e) => jcs(e) + '\n').join(''); }
  ref(fragment = Object.keys(this.keys)[0], versionId = this.versionId) {
    const at = this.entries.find((e) => e.versionId === versionId)?.state.id ?? this.location;
    return { did: this.did, verificationMethod: `${at}#${fragment}`, versionId };
  }
}
export const webvh = (options) => new Signer('webvh', options);
export const vh = (options) => new Signer('vh', options);

// ---------- did:btco signers: versions are inscriptions on the DID's sat ----------
let nextSat = 5_000_000_000;
export const freshSat = () => (nextSat += 1000);
export const PREFIX = { mainnet: '', signet: 'sig:', testnet: 'test:', regtest: 'reg:' };
export const btcoDid = (sat, network = 'regtest') => `did:btco:${PREFIX[network]}${sat}`;

export class BtcoSigner {
  constructor(chain, { network = 'regtest' } = {}) {
    this.method = 'btco'; this.chain = chain; this.sat = freshSat();
    this.did = btcoDid(this.sat, network);
    this.key = freshKey('btco signing'); this.keys = { 'key-1': this.key }; this.versions = [];
  }
  document(keys = this.keys, extra = {}) {
    return {
      '@context': MULTIKEY_CONTEXT, id: this.did,
      verificationMethod: Object.entries(keys).map(([f, k]) => ({ id: `${this.did}#${f}`, type: 'Multikey', controller: this.did, publicKeyMultibase: k.multikey })),
      assertionMethod: Object.keys(keys).map((f) => `${this.did}#${f}`), ...extra,
    };
  }
  /** Inscribe a version listing `keys`; returns its versionId, the inscription id. */
  inscribe(keys = this.keys, at = {}, extra = {}) {
    this.keys = keys;
    const [id] = this.chain.inscribe(this.sat, [rawEnvelope({ metadata: encode(this.document(keys, extra)), contentType: 'text/plain', body: utf8('did') })], at);
    this.versions.push(id);
    return id;
  }
  replaceKey(at) { this.key = freshKey('btco replacement'); return this.inscribe({ 'key-2': this.key }, at); }
  deactivate(at) { return this.inscribe(this.keys, at, { deactivated: true }); }
  ref(fragment = Object.keys(this.keys)[0], versionId = this.versions.at(-1)) {
    return { did: this.did, verificationMethod: `${this.did}#${fragment}`, versionId };
  }
}

// ---------- The asset log ----------
export const descriptor = (bytes, mediaType = 'text/plain') => ({ mediaType, size: bytes.length, digest: digest(bytes) });

export class World {
  constructor(author, { bytes = utf8('version 1'), mediaType = 'text/plain', asset = {}, state = {}, parameters, time, sign, network = 'regtest' } = {}) {
    this.author = author; this.network = network;
    this.resources = new Map([[digest(bytes), bytes]]);
    const ref = author.ref();
    this.prelim = {
      versionId: '{SCID}', versionTime: time ?? assetTime(),
      parameters: parameters ?? { method: PROFILE, scid: '{SCID}', updateKeys: [] },
      state: {
        id: 'did:og:{SCID}', operation: 'create', author: ref,
        asset: { name: 'Harbor at dawn', status: 'active', network, resource: descriptor(bytes, mediaType), aliases: [], ...asset },
        transitions: [{ from: null, to: digest(bytes) }], ...state,
      },
    };
    this.prelim = clone(this.prelim);
    const g = genesis(this.prelim, sign ?? ((doc) => proof(author.key, doc, ref.verificationMethod)));
    this.entries = [g.entry]; this.scid = g.scid; this.did = `did:og:${g.scid}`;
  }
  get head() { return this.entries.at(-1); }
  /**
   * An entry after `parent` (default the head). `change` edits a copy of the
   * parent's state. `by` signs with its current key and reference.
   */
  entry(change = () => {}, { parent = this.head, by = this.author, editor = false, ref = by.ref(), signWith = by.key, parameters = {}, time = assetTime(), push = true, authorRef, sign, method } = {}) {
    const state = clone(parent.state);
    state.operation = 'update'; state.transitions = [];
    delete state.editor; delete state.supersedes;
    if (editor) state.editor = ref; else state.author = ref;
    if (authorRef) state.author = authorRef;
    change(state);
    const e = next(parent, clone({ versionTime: time, parameters, state }), sign ?? ((doc) => proof(signWith, doc, method ?? ref.verificationMethod)));
    if (push) this.entries.push(e);
    return e;
  }
  /** Within `change`: replace the resource with a new version. */
  version(state, text, mediaType = state.asset.resource.mediaType) {
    const bytes = typeof text === 'string' ? utf8(text) : text;
    this.resources.set(digest(bytes), bytes);
    const from = state.asset.resource.digest;
    state.asset.resource = descriptor(bytes, mediaType);
    state.transitions = [{ from, to: state.asset.resource.digest }];
  }
  edit(text, options) { return this.entry((s) => this.version(s, text), options); }
  rename(name, options) { return this.entry((s) => { s.asset.name = name; }, options); }
  deactivate(options = {}) {
    return this.entry((s) => { s.operation = 'deactivate'; s.asset.status = 'deactivated'; }, { parameters: { deactivated: true }, ...options });
  }
  /** The anchoring entry on `sat` (P9.10). */
  anchorEntry(sat, { body = 'none', preview, change = () => {}, ...options } = {}) {
    return this.entry((s) => {
      s.asset.aliases = [...s.asset.aliases, btcoDid(sat, this.network)];
      s.asset.body = body;
      if (preview) s.asset.preview = preview;
      change(s);
    }, options);
  }
}

/** Compact JSON lines, in the order given, with any raw line replacing an entry. */
export const logBytes = (entries) => utf8(entries.map((e) => (typeof e === 'string' ? e : jcs(e)) + '\n').join(''));

// ---------- Evidence sets ----------
export const OBTAINED = '2026-03-01T00:00:00Z';
export const input = (kind, source, bytes, extra = {}) => ({ kind, source, digest: digest(bytes), bytes, ...extra });
/**
 * An evidence set with no Bitcoin input: copies of the log, signer histories
 * and resource bytes. `histories: []` or `resources: []` leaves them out.
 */
export function evidence(world, { logs, histories, resources, checkpoint = null, extra = [], original } = {}) {
  const inputs = [];
  (logs ?? [world.entries]).forEach((log, i) => inputs.push(input('log', `copy-${i + 1}/did.jsonl`, log instanceof Uint8Array ? log : logBytes(log))));
  const hs = (histories ?? [world.author]).filter((h) => (h.method ?? '') !== 'btco').map((h, i) => (h instanceof Signer ? { did: h.did, log: h.log() } : h)).map((h, i) => ({ source: `signer-${i + 1}/did.jsonl`, obtained: OBTAINED, ...h }));
  for (const h of hs) inputs.push(input('signer-history', h.source, utf8(h.log), { did: h.did }));
  (resources ?? [...world.resources.values()]).forEach((b, i) => inputs.push(input('resource', `resource-${i + 1}`, b)));
  inputs.push(...extra);
  return { original: original ?? world.did, checkpoint, inputs, signerHistories: hs.map(({ did, source, obtained }) => ({ did, source, obtained })), network: null, tip: null, depth: null };
}

// ---------- CBOR (P14.12), with the invalid and unusual forms some cases need ----------
export class Raw { constructor(...bytes) { this.bytes = concat(...bytes.map((b) => (typeof b === 'number' ? Uint8Array.of(b) : b))); } }
const head = (major, n) => {
  const t = major << 5;
  if (n < 24) return Uint8Array.of(t | n);
  if (n < 0x100) return Uint8Array.of(t | 24, n);
  if (n < 0x10000) return Uint8Array.of(t | 25, n >> 8, n & 0xff);
  const b = Buffer.alloc(n < 0x100000000 ? 5 : 9);
  if (b.length === 5) { b[0] = t | 26; b.writeUInt32BE(n, 1); } else { b[0] = t | 27; b.writeBigUInt64BE(BigInt(n), 1); }
  return new Uint8Array(b);
};
/** Deterministic CBOR of a JSON value; `Raw` values are copied in as they are; `keyOrder` may reorder map members. */
export function encode(v, keyOrder = (keys) => keys) {
  if (v instanceof Raw) return v.bytes;
  if (v === null) return Uint8Array.of(0xf6);
  if (typeof v === 'boolean') return Uint8Array.of(v ? 0xf5 : 0xf4);
  if (typeof v === 'number') {
    if (Number.isSafeInteger(v)) return v >= 0 ? head(0, v) : head(1, -1 - v);
    return float(v);
  }
  if (typeof v === 'string') { const b = utf8(v); return concat(head(3, b.length), b); }
  if (Array.isArray(v)) return concat(head(4, v.length), ...v.map((x) => encode(x, keyOrder)));
  const keys = keyOrder(Object.keys(v));
  return concat(head(5, keys.length), ...keys.flatMap((k) => [encode(k), encode(v[k], keyOrder)]));
}
export function float(v, width = 64) {
  if (width === 64) { const b = Buffer.alloc(9); b[0] = 0xfb; b.writeDoubleBE(v, 1); return new Uint8Array(b); }
  if (width === 32) { const b = Buffer.alloc(5); b[0] = 0xfa; b.writeFloatBE(v, 1); return new Uint8Array(b); }
  // Half precision: enough for the simple normal values the cases use.
  const s = v < 0 || Object.is(v, -0) ? 1 : 0; const a = Math.abs(v);
  if (a === 0) return Uint8Array.of(0xf9, s << 7, 0);
  const e = Math.floor(Math.log2(a)); const m = Math.round((a / 2 ** e - 1) * 1024);
  const bits = (s << 15) | ((e + 15) << 10) | m;
  return Uint8Array.of(0xf9, bits >> 8, bits & 0xff);
}

// ---------- ord envelopes ----------
const push = (d) => (d.length <= 75 ? concat(Uint8Array.of(d.length), d) : d.length <= 255 ? concat(Uint8Array.of(0x4c, d.length), d) : concat(Uint8Array.of(0x4d, d.length & 0xff, d.length >> 8), d));
const pieces = (b, n = 520) => { const out = []; for (let i = 0; i < b.length; i += n) out.push(b.subarray(i, i + n)); return out; };
/** An envelope with chosen fields. `extra` is [[tag, bytes], …], placed after the metadata. */
export function rawEnvelope({ contentType, metaprotocol, metadata, body, extra = [], chunk = 520 }) {
  const parts = [Uint8Array.of(0x00, 0x63), push(utf8('ord'))];
  const field = (tag, bytes) => parts.push(push(Uint8Array.of(tag)), push(bytes));
  if (contentType !== undefined && contentType !== null) field(1, utf8(contentType));
  if (metaprotocol) field(7, utf8(metaprotocol));
  if (metadata) for (const c of pieces(metadata, chunk)) field(5, c);
  for (const [tag, bytes] of extra) field(tag, bytes);
  if (body) { parts.push(Uint8Array.of(0x00)); for (const c of pieces(body)) parts.push(push(c)); }
  parts.push(Uint8Array.of(0x68));
  return concat(...parts);
}
/** An envelope's fields in the order written, and its body, or null when it has none. */
export function envelopeFields(s) {
  let i = 6; // OP_FALSE OP_IF, then a push of 'ord'
  const pull = () => { const o = s[i++]; let n = o; if (o === 0x4c) n = s[i++]; else if (o === 0x4d) { n = s[i] | (s[i + 1] << 8); i += 2; } const d = s.subarray(i, i + n); i += n; return d; };
  const fields = []; let body = null;
  while (s[i] !== 0x68 && i < s.length) {
    const tag = pull();
    if (tag.length === 0) { const parts = []; while (s[i] !== 0x68 && i < s.length) parts.push(pull()); body = new Uint8Array(Buffer.concat(parts)); break; }
    fields.push({ tag: tag[0], value: pull() });
  }
  return { fields, body };
}
/**
 * The envelopes of one publication (P9.17, P9.32). `split` lists how many
 * entries each part carries. `body` defaults to what the last entry signs,
 * looked up in `world`.
 */
export function publication(world, entries, { split, body, contentType, envelope = {}, metadata = (m) => m, keyOrder } = {}) {
  const last = entries.at(-1).state.asset;
  if (body === undefined) {
    const want = last.body === 'full' ? last.resource : last.body === 'preview' ? last.preview : null;
    body = want ? world.resources.get(want.digest) : null;
    if (want && contentType === undefined) contentType = want.mediaType;
  }
  const counts = split ?? [entries.length];
  let at = 0;
  return counts.map((n, i) => {
    const m = { entries: entries.slice(at, at += n) };
    if (counts.length > 1) m.part = [i + 1, counts.length];
    const final = i === counts.length - 1;
    return rawEnvelope({ metaprotocol: 'og', metadata: encode(metadata(m, i), keyOrder), ...(final ? { body, contentType } : {}), ...(typeof envelope === 'function' ? envelope(i, final) : final ? envelope : {}) });
  });
}

// ---------- A synthetic chain ----------
export class Chain {
  constructor({ network = 'regtest', height = 200 } = {}) { this.network = network; this.height = height; this.sats = new Map(); this.holders = new Map(); this.ids = 0; this.name = `chain-${labels++}`; }
  /**
   * Inscribe envelopes on `sat` in order. Each takes a new block unless
   * `sameBlock`; `height` and `txIndex` place them exactly.
   */
  inscribe(sat, envelopes, { sameBlock = false, height, txIndex = 1 } = {}) {
    const list = this.sats.get(sat) ?? [];
    const out = envelopes.map((envelope, i) => {
      if (height === undefined && (!sameBlock || i === 0 && sameBlock === 'new')) this.height++;
      const h = height ?? this.height;
      this.height = Math.max(this.height, h);
      const id = `${hash64(`${this.name} tx ${this.ids++}`)}i0`;
      list.push({ id, height: h, txIndex: txIndex + i, inscriptionIndex: 0, envelope });
      return id;
    });
    list.sort((a, b) => a.height - b.height || a.txIndex - b.txIndex || a.inscriptionIndex - b.inscriptionIndex);
    this.sats.set(sat, list);
    return out;
  }
  publish(world, sat, entries, options = {}, at) { return this.inscribe(sat, publication(world, entries, options), at); }
  holder(sat) { return this.holders.get(sat) ?? { address: `bcrt1q${hash64('address ' + sat).slice(0, 38)}`, outpoint: `${hash64('holder ' + sat)}:0` }; }
  tip(after = 9) { const height = this.height + after; return { height, hash: hash64(`${this.name} block ${height}`) }; }
  read(sat, tip, { complete = true, holder, omit = [], change = (r) => r } = {}) {
    return change({
      network: this.network, sat, tip, complete, holder: holder === undefined ? this.holder(sat) : holder,
      inscriptions: (this.sats.get(sat) ?? []).filter((x) => x.height <= tip.height && !omit.includes(x.id))
        .map(({ id, height, txIndex, inscriptionIndex }) => ({ id, height, txIndex, inscriptionIndex, confirmations: tip.height - height + 1 })),
    });
  }
  /**
   * The evidence set P9.18 names: a read of each sat (default all), its
   * inscriptions, and the signers' resolved logs. `reads` gives options per
   * sat; `unread` lists inscription ids to leave out as inputs.
   */
  evidence(world, { sats, reads = {}, unread = [], histories, resources = [], logs = [], checkpoint = null, tip = this.tip(), depth = 1, extra = [], network = this.network, original, order = (x) => x } = {}) {
    const base = evidence(world, { logs, histories: histories ?? [world.author], resources, checkpoint, original });
    const inputs = [];
    for (const sat of sats ?? [...this.sats.keys()]) {
      if (reads[sat] === null) continue;
      const r = this.read(sat, tip, reads[sat]);
      inputs.push(input('sat-read', `sat-${sat}.json`, utf8(JSON.stringify(r))));
      const listed = new Set((r.inscriptions ?? []).map((x) => x.id));
      for (const x of this.sats.get(sat) ?? []) if (listed.has(x.id) && !unread.includes(x.id)) inputs.push(input('inscription', `index:${x.id}`, x.envelope));
    }
    return { ...base, inputs: order([...inputs, ...base.inputs, ...extra]), network, tip, depth };
  }
}

/** An anchored Original with a did:webvh author: genesis, then the anchoring entry, on its own sat. */
export function anchored({ author = webvh(), chain = new Chain(), body = 'none', preview, before = () => {}, world: options, publish = {}, at, sat = freshSat(), entry = {} } = {}) {
  const world = new World(author, { ...options, network: chain.network });
  before(world);
  world.anchorEntry(sat, { body, preview, ...entry });
  const ids = chain.publish(world, sat, world.entries, publish, at);
  return { author, chain, world, sat, ids };
}

// ---------- Bundles (P14.10) ----------
export const signerPath = (did) => `signers/${hex(sha256(utf8(did)))}/did.jsonl`;
export function bundle(world, { entries = world.entries, signers = [world.author], resources = [...world.resources.values()], manifest = {}, files = {}, pack = zip } = {}) {
  const m = {
    format: 'originals-bundle/0.1', profile: PROFILE, original: world.did,
    checkpoint: entries.at(-1).versionId, head: entries.at(-1).versionId, completeness: 'complete', missing: [], ...manifest,
  };
  const contents = { 'originals-bundle.json': utf8(jcs(m)), 'asset/did.jsonl': logBytes(entries) };
  for (const s of signers) if (s.method !== 'btco') contents[signerPath(s.did)] = utf8(s.log());
  for (const b of resources) contents[`resources/${digest(b)}`] = b;
  for (const [name, bytes] of Object.entries(files)) { if (bytes === null) delete contents[name]; else contents[name] = bytes; }
  return pack(contents);
}
/** An evidence set of one bundle. */
export function bundleEvidence(world, bytes, { signers = [world.author], extra = [], ...rest } = {}) {
  return {
    original: world.did, checkpoint: null, inputs: [input('bundle', 'bundle', bytes), ...extra],
    signerHistories: signers.filter((s) => s.method !== 'btco').map((s) => ({ did: s.did, source: 'bundle', obtained: OBTAINED })), network: null, tip: null, depth: null, ...rest,
  };
}

// ---------- ZIP archives with chosen, even wrong, headers ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const jsCrc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export const crc32 = nativeCrc ? (b) => nativeCrc(b) >>> 0 : jsCrc;
/**
 * An archive of `items` in the order given: `{ name | nameBytes, data, mode,
 * method, flags, date, raw }`. `method: 8` stores `data` deflated. Every
 * default is what P14.10 fixes for a writer.
 */
export function zipOf(items) {
  const locals = [], central = []; let at = 0;
  for (const { name, nameBytes = utf8(name), data, mode = 0o100644, method = 0, flags = 0x0800, date = 0x0021 } of items) {
    const stored = method === 8 ? new Uint8Array(deflateRawSync(data)) : data;
    const crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(method ? 20 : 10, 4); h.writeUInt16LE(flags, 6); h.writeUInt16LE(method, 8); h.writeUInt16LE(date, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(stored.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nameBytes.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x0314, 4); c.writeUInt16LE(method ? 20 : 10, 6); c.writeUInt16LE(flags, 8); c.writeUInt16LE(method, 10); c.writeUInt16LE(date, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(stored.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nameBytes.length, 28); c.writeUInt32LE((mode << 16) >>> 0, 38); c.writeUInt32LE(at, 42);
    locals.push(h, nameBytes, stored); central.push(c, nameBytes); at += 30 + nameBytes.length + stored.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(items.length, 8); end.writeUInt16LE(items.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  const all = Buffer.concat([...locals, ...central, end]);
  return new Uint8Array(all.buffer, all.byteOffset, all.length);
}
/** The items of a bundle's archive, for `zipOf`, sorted as a writer sorts them. */
export const itemsOf = (contents) => Object.entries(contents).map(([name, data]) => ({ name, data })).sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)));
/** Every header of an archive, read from its central directory and local headers. */
export function zipHeaders(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
  const e = b.length - 22;
  const out = { comment: b.readUInt32LE(e) !== 0x06054b50 || b.readUInt16LE(e + 20) !== 0, entries: [], contiguous: true };
  if (out.comment) return out;
  let at = b.readUInt32LE(e + 16), expect = 0; const n = b.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    const len = b.readUInt16LE(at + 28), o = b.readUInt32LE(at + 42), size = b.readUInt32LE(at + 24);
    const name = b.subarray(at + 46, at + 46 + len);
    const local = { need: b.readUInt16LE(o + 4), flags: b.readUInt16LE(o + 6), method: b.readUInt16LE(o + 8), time: b.readUInt16LE(o + 10), date: b.readUInt16LE(o + 12), extra: b.readUInt16LE(o + 28) };
    out.entries.push({ name: name.toString('utf8'), nameBytes: name, made: b.readUInt16LE(at + 4), need: b.readUInt16LE(at + 6), flags: b.readUInt16LE(at + 8), method: b.readUInt16LE(at + 10), time: b.readUInt16LE(at + 12), date: b.readUInt16LE(at + 14), extra: b.readUInt16LE(at + 30), comment: b.readUInt16LE(at + 32), disk: b.readUInt16LE(at + 34), internal: b.readUInt16LE(at + 36), external: b.readUInt32LE(at + 38), local, data: bytes.subarray(o + 30 + len + local.extra, o + 30 + len + local.extra + size) });
    if (o !== expect) out.contiguous = false;
    expect = o + 30 + len + local.extra + size;
    at += 46 + len + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  if (expect !== b.readUInt32LE(e + 16) || at !== e) out.contiguous = false;
  return out;
}
