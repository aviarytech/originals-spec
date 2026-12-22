// Section 14, part one: numbers, lines, entry members, proofs and hashes, limits.
import { row, lineOf, start, refuses, accepts, refusesGenesis, anchors, noAnchor, anchored, later, evidence, webvh, World, clone, proof, freshKey, jcs, logBytes, utf8, grant, concat, digest, next, encode, Raw, descriptor } from './_kit.mjs';
import { sized } from './_sized.mjs';
import { base58 } from '@scure/base';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { ed25519 } from '@noble/curves/ed25519.js';

const withMetadata = (metadata) => (w) => w.entry((s) => { s.asset.metadata = metadata; });
const rawNumber = (signed, from, to) => (w) => { const entry = withMetadata({ n: signed })(w); return { entry, log: lineOf(w, (l) => l.replace(`"n":${from}`, `"n":${to}`)) }; };

// ---------- P14.3: numbers, strings, nesting ----------
row('T14-021', 'numbers past 2^53 − 1 as written', async (t) => {
  await refuses(t, '1e16', rawNumber(1e16, '10000000000000000', '1e16'), { rules: ['P14.3', 'P5.7'] });
  await refuses(t, '9007199254740993.0', rawNumber(9007199254740992, '9007199254740992', '9007199254740993.0'), { rules: ['P14.3', 'P5.7'] });
  await accepts(t, 'the largest number allowed', withMetadata({ n: 9007199254740991 }));
});
row('T14-068', 'negative zero', async (t) => {
  for (const z of ['-0', '-0.0']) await refuses(t, z, rawNumber(0, '0', z), { rules: ['P14.3', 'P5.7'] });
  await accepts(t, 'zero', withMetadata({ n: 0 }));
});
row('T14-069', 'a lone surrogate escape', async (t) => {
  // Signed over U+FFFD, which is what a parser that lets the surrogate through encodes it as.
  await refuses(t, '\\ud800', (w) => { const entry = withMetadata({ s: '\ufffd' })(w); return { entry, log: lineOf(w, (l) => l.replace('\ufffd', '\\ud800')) }; }, { rules: ['P14.3', 'P5.7'] });
  await accepts(t, 'a surrogate pair written as escapes', (w) => { const entry = withMetadata({ s: '😀' })(w); return { entry, log: lineOf(w, (l) => l.replace('😀', '\\ud83d\\ude00')) }; });
});
const nested = (levels) => { let v = []; for (let i = 1; i < levels - 4; i++) v = [v]; return { deep: v }; }; // entry 1, state 2, asset 3, metadata 4
row('T14-070', 'nesting of 64 and 65 levels', async (t) => {
  await accepts(t, '64 levels', withMetadata(nested(64)));
  await refuses(t, '65 levels', withMetadata(nested(65)), { rules: ['P14.3', 'P5.7'] });
});

// ---------- P14.2: lines and times ----------
row('T14-022', 'a log that breaks the line format', async (t) => {
  const { world: w } = start(); const good = new TextDecoder().decode(logBytes(w.entries));
  for (const [what, text] of [
    ['CR LF line ends', good.replaceAll('\n', '\r\n')], ['a carriage return after the last line', good.slice(0, -1) + '\r\n'],
    ['spaces after commas', w.entries.map((e) => jcs(e).replaceAll('","', '", "') + '\n').join('')],
    ['an entry over several lines', w.entries.map((e) => JSON.stringify(e, null, 1) + '\n').join('')],
    ['no final line feed', good.slice(0, -1)], ['an empty line', good + '\n'],
  ]) {
    const r = await t.report(evidence(w, { logs: [utf8(text)] }));
    t.ok(r.axes?.outcome !== 'verified', `${what}: outcome is verified`);
    // With an extra empty line every real entry stands before the fault, so only the outcome tells.
    if (what !== 'an empty line') t.ok(!w.entries.every((e) => t.label(r, e)?.status === 'accepted'), `${what}: every entry was accepted`);
  }
  t.verified(await t.report(evidence(w)));
});
row('T14-028', 'whitespace outside strings, and key order', async (t) => {
  await refuses(t, 'a space after a colon', (w) => { const entry = w.rename('x'); return { entry, log: lineOf(w, (l) => l.replace('"name":"x"', '"name": "x"')) }; }, { rules: 'P14.2' });
  await accepts(t, 'keys in another order', (w) => { const entry = w.rename('x'); return { entry, log: lineOf(w, () => JSON.stringify({ proof: entry.proof, versionTime: entry.versionTime, versionId: entry.versionId, state: Object.fromEntries(Object.entries(entry.state).reverse()), parameters: entry.parameters })) }; });
  await accepts(t, 'other string escapes', (w) => { const entry = w.rename('xyz'); return { entry, log: lineOf(w, (l) => l.replace('"name":"xyz"', '"name":"\\u0078yz"')) }; });
});
row('T14-061', 'versionTime less than a millisecond later, or too precise', async (t) => {
  const at = (time) => (w) => w.rename('x', { time });
  const plus = (e, ms) => new Date(Date.parse(e.versionTime) + ms).toISOString();
  await refuses(t, 'the same time', (w) => at(w.head.versionTime)(w), { rules: ['P14.2', 'P5.7'] });
  await refuses(t, 'the same time, written with milliseconds', (w) => at(plus(w.head, 0))(w), { rules: ['P14.2', 'P5.7'] });
  await refuses(t, 'an earlier time', (w) => at(plus(w.head, -1))(w), { rules: ['P14.2', 'P5.7'] });
  await refuses(t, 'four fractional digits', (w) => at(plus(w.head, 5).replace('Z', '1Z'))(w), { rules: ['P14.2', 'P5.7'] });
  await refuses(t, 'an offset in place of Z', (w) => at(plus(w.head, 5000).replace('Z', '+00:00'))(w), { rules: ['P14.2', 'P5.7'] });
  await accepts(t, 'one millisecond later', (w) => at(plus(w.head, 1))(w));
});

// ---------- P14.1: parameters ----------
const params = (parameters) => (w) => w.rename('x', { parameters });
row('T14-001', 'a later entry that sets method', async (t) => {
  for (const m of ['og:1.0-draft.1', 'did:vh:1.0', 'og:2.0']) await refuses(t, `method ${m}`, params({ method: m }), { rules: 'P14.1' });
});
row('T14-052', 'parameters P14.1 does not allow', async (t) => {
  const g = { method: 'og:1.0-draft.1', scid: '{SCID}', updateKeys: [] };
  for (const [what, p] of [['a witness parameter', { ...g, witness: {} }], ['a portable parameter', { ...g, portable: true }], ['a null member', { ...g, nextKeyHashes: null }], ['updateKeys null', { ...g, updateKeys: null }]]) await refusesGenesis(t, `genesis with ${what}`, { parameters: p }, 'P14.1');
  for (const [what, p] of [['scid', { scid: 'x' }], ['ttl', { ttl: 60 }], ['a null updateKeys', { updateKeys: null }], ['deactivated false', { deactivated: false }]]) await refuses(t, `later entry with ${what}`, params(p), { rules: 'P14.1' });
});
row('T14-080', 'genesis parameters exactly method, scid and empty updateKeys', async (t) => {
  await accepts(t, 'the genesis alone', (w) => w.head, { edit: false });
  await refuses(t, 'an entry by a key the author DID does not list', (w) => w.rename('x', { signWith: freshKey('nobody') }), { rules: ['P5.3', 'P5.4'], identity: true });
});
row('T14-081', 'genesis with no updateKeys', (t) => refusesGenesis(t, 'no updateKeys', { parameters: { method: 'og:1.0-draft.1', scid: '{SCID}' } }));
row('T14-082', 'non-empty updateKeys', async (t) => {
  const author = webvh();
  await refusesGenesis(t, 'genesis listing the author’s key', { author, parameters: { method: 'og:1.0-draft.1', scid: '{SCID}', updateKeys: [author.key.multikey] } });
  await refuses(t, 'later entry listing the author’s key', (w, a) => w.rename('x', { parameters: { updateKeys: [a.key.multikey] } }), { rules: ['P14.1', 'P5.10'] });
});
row('T14-083', 'an editor entry with updateKeys', async (t) => {
  const editing = (parameters) => (w) => { const e = webvh(); w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }); return { entry: w.rename('x', { by: e, editor: true, parameters }), signers: [e] }; };
  await refuses(t, 'an empty updateKeys', editing({ updateKeys: [] }), { rules: ['P14.1', 'P5.16'] });
  await accepts(t, 'no parameters', editing({}));
});
row('T14-084', 'the optional empty updateKeys', async (t) => {
  await accepts(t, 'later author entry', params({ updateKeys: [] }));
  await accepts(t, 'deactivation', (w) => w.deactivate({ parameters: { deactivated: true, updateKeys: [] } }), { axes: { lifecycle: 'deactivated' } });
});

// ---------- P14.4–P14.7: members ----------
row('T14-012', 'a member section 14 does not list, at any level', async (t) => {
  const put = (path) => (w) => { const e = webvh(); w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }); return { entry: w.entry((s) => { path(s).note = 'x'; }), signers: [e] }; };
  for (const [what, path] of [['state', (s) => s], ['asset', (s) => s.asset], ['resource', (s) => s.asset.resource], ['a grant', (s) => s.asset.editors[0]], ['the signer reference', (s) => s.author]]) await refuses(t, `in ${what}`, put(path), { rules: ['P14.4', 'P5.7', 'P14.5', 'P14.6', 'P5.15'] });
  await refuses(t, 'in a transition', (w) => w.entry((s) => { w.version(s, 'v3'); s.transitions[0].note = 'x'; }), { rules: ['P14.4', 'P5.7'] });
});
row('T14-013', 'a resource digest in another encoding or hash', async (t) => {
  const bytes = utf8('version 3');
  const with512 = 'z' + base58.encode(concat(Uint8Array.of(0x13, 0x40), sha512(bytes)));
  const padded = 'z1' + digest(bytes).slice(1); const cut = 'z' + base58.encode(concat(Uint8Array.of(0x12, 0x1f), sha256(bytes).subarray(0, 31)));
  const b64 = 'u' + Buffer.from(concat(Uint8Array.of(0x12, 0x20), sha256(bytes))).toString('base64url');
  for (const [what, d] of [['SHA-512', with512], ['a leading zero byte', padded], ['a truncated hash', cut], ['base64url', b64], ['no z', digest(bytes).slice(1)]]) {
    await refuses(t, what, (w) => w.entry((s) => { w.version(s, bytes); s.asset.resource.digest = d; s.transitions[0].to = d; }), { rules: ['P14.7', 'P4.2'] });
  }
});
row('T14-014', 'an empty editors array', (t) => refuses(t, 'editors []', (w) => w.entry((s) => { s.asset.editors = []; }), { rules: ['P14.5', 'P5.15'] }));
row('T14-015', 'size without digest', (t) => refuses(t, 'size + 1', (w) => w.entry((s) => { s.asset.resource.size++; }), { rules: ['P14.6'] }));
row('T14-020', 'the transitions each entry must carry', async (t) => {
  await refusesGenesis(t, 'genesis with no transition', { state: { transitions: [] } });
  await refuses(t, 'a change with no transition', (w) => w.entry((s) => { w.version(s, 'v3'); s.transitions = []; }), { rules: ['P14.4', 'P4.1', 'P4.2'] });
  await refuses(t, 'a transition with no change', (w) => w.entry((s) => { const d = s.asset.resource.digest; s.transitions = [{ from: d, to: d }]; }), { rules: ['P14.4', 'P4.1', 'P4.2'] });
  await refuses(t, 'a wrong `from`', (w) => w.entry((s) => { w.version(s, 'v3'); s.transitions[0].from = null; }), { rules: ['P14.4', 'P4.1', 'P4.2'] });
  await refuses(t, 'two transitions', (w) => w.entry((s) => { w.version(s, 'v3'); s.transitions.push(s.transitions[0]); }), { rules: ['P14.4', 'P4.1', 'P4.2'] });
  await accepts(t, 'one per change', (w) => w.edit('v3'));
});
row('T14-026', 'names of 1,024 and 1,025 UTF-16 code units', async (t) => {
  await accepts(t, '1,024 letters', (w) => w.rename('a'.repeat(1024)));
  await accepts(t, '512 emoji', (w) => w.rename('😀'.repeat(512)));
  await refuses(t, '1,025 letters', (w) => w.rename('a'.repeat(1025)), { rules: 'P14.5' });
  await refuses(t, '512 emoji and a letter', (w) => w.rename('😀'.repeat(512) + 'a'), { rules: 'P14.5' });
  await refuses(t, 'an empty name', (w) => w.rename(''), { rules: 'P14.5' });
});
row('T14-051', 'aliases of other methods, or repeated', async (t) => {
  const alias = (...a) => (w) => w.entry((s) => { s.asset.aliases = a; });
  await refuses(t, 'did:web', alias('did:web:example.com'), { rules: ['P14.5', 'P3.9'] });
  await refuses(t, 'did:key', alias(`did:key:${freshKey().multikey}`), { rules: ['P14.5', 'P3.9'] });
  const h = webvh();
  await refuses(t, 'the same did:webvh twice', alias(h.did, h.did), { rules: ['P14.5', 'P3.9'] });
  await accepts(t, 'one did:webvh', alias(h.did));
});
row('T14-054', 'a mediaType with a parameter', async (t) => {
  await refuses(t, 'text/plain; charset=utf-8', (w) => w.entry((s) => w.version(s, 'v3', 'text/plain; charset=utf-8')), { rules: ['P14.6'] });
  await accepts(t, 'text/plain', (w) => w.entry((s) => w.version(s, 'v3', 'text/plain')));
});
row('T14-004', 'previews P14.5 to P14.7 do not allow', async (t) => {
  const pic = utf8('RIFF....WEBP preview');
  for (const [what, change] of [['a media type with a parameter', (p) => { p.mediaType = 'image/webp; q=1'; }], ['a digest in another encoding', (p) => { p.digest = '1' + p.digest; }], ['another member', (p) => { p.width = 10; }], ['size 0', (p) => { p.size = 0; }], ['size 8,193', (p) => { p.size = 8193; }]]) {
    const preview = descriptor(pic, 'image/webp'); change(preview);
    await noAnchor(t, what, { body: 'preview', preview, publish: { body: pic, contentType: 'image/webp' } });
  }
});

// ---------- P14.8: proofs and keys ----------
row('T14-023', 'a proof member P14.8 does not list', async (t) => {
  const signed = (extra) => (w, a) => w.rename('x', { sign: (doc) => proof(a.key, doc, a.ref().verificationMethod, extra) });
  for (const extra of [{ created: '2026-02-01T00:00:00Z' }, { domain: 'example.com' }, { nonce: 'x' }]) await refuses(t, Object.keys(extra)[0], signed(extra), { rules: ['P14.8', 'P14.4', 'P5.7'] });
});
/** The proof lib makes, with the signature bytes chosen by the case. */
const signedBy = (k, doc, method, make) => {
  const options = { type: 'DataIntegrityProof', cryptosuite: 'eddsa-jcs-2022', verificationMethod: method, proofPurpose: 'assertionMethod' };
  return { ...options, proofValue: 'z' + base58.encode(make(concat(sha256(utf8(jcs(options))), sha256(utf8(jcs(doc)))), k)) };
};
const IDENTITY = Uint8Array.of(1, ...new Uint8Array(31));
const N = ed25519.Point.Fn.ORDER;
const le = (n) => { const b = new Uint8Array(32); for (let i = 0; i < 32; i++) { b[i] = Number(n & 0xffn); n >>= 8n; } return b; };
const fromLE = (b) => b.reduceRight((n, x) => (n << 8n) | BigInt(x), 0n);
const listKey = (publicKeyMultibase) => (w, a) => { const doc = a.document(a.location, a.keys); doc.verificationMethod[0].publicKeyMultibase = publicKeyMultibase; a.append(doc); };
const mk = (prefix, pub) => 'z' + base58.encode(concat(Uint8Array.from(prefix), pub));
row('T14-065', 'small-order points', async (t) => {
  await refuses(t, 'a small-order public key', (w, a) => {
    listKey(mk([0xed, 1], IDENTITY))(w, a);
    return w.rename('x', { ref: a.ref('key-1'), sign: (doc) => signedBy(null, doc, a.ref('key-1').verificationMethod, () => concat(IDENTITY, new Uint8Array(32))) });
  }, { rules: ['P14.8', 'P5.3'], identity: true });
  await refuses(t, 'a small-order R', (w, a) => w.rename('x', { sign: (doc) => signedBy(a.key, doc, a.ref().verificationMethod, (data, k) => {
    const { scalar } = ed25519.utils.getExtendedPublicKey(k.secret);
    const h = fromLE(sha512(concat(IDENTITY, k.pub, data))) % N;
    return concat(IDENTITY, le((h * scalar) % N));
  }) }), { rules: ['P14.8', 'P5.3'], identity: true });
  await refuses(t, 'S not reduced', (w, a) => w.rename('x', { sign: (doc) => signedBy(a.key, doc, a.ref().verificationMethod, (data, k) => {
    const sig = ed25519.sign(data, k.secret); return concat(sig.subarray(0, 32), le(fromLE(sig.subarray(32)) + N));
  }) }), { rules: ['P14.8', 'P5.3'], identity: true });
});
row('T14-066', 'a proofValue in another form', async (t) => {
  const value = (f) => (w, a) => w.rename('x', { sign: (doc) => { const p = proof(a.key, doc, a.ref().verificationMethod); return { ...p, proofValue: f(p.proofValue) }; } });
  const raw = (v) => base58.decode(v.slice(1));
  for (const [what, f] of [['base64url', (v) => 'u' + Buffer.from(raw(v)).toString('base64url')], ['no prefix', (v) => v.slice(1)], ['63 bytes', (v) => 'z' + base58.encode(raw(v).subarray(0, 63))], ['65 bytes', (v) => 'z' + base58.encode(concat(raw(v), Uint8Array.of(0)))], ['empty', () => 'z']]) await refuses(t, what, value(f), { rules: ['P14.8'] });
});
row('T14-067', 'signer keys that are not 32-byte Ed25519 Multikeys', async (t) => {
  const bad = (multibase) => (w, a) => { const k = a.key; listKey(multibase(k))(w, a); return w.rename('x', { ref: a.ref('key-1') }); };
  for (const [what, f] of [['the secp256k1 prefix', (k) => mk([0xe7, 1], concat(Uint8Array.of(2), k.pub))], ['the secp256k1 prefix on the same key', (k) => mk([0xe7, 1], k.pub)], ['31 bytes', (k) => mk([0xed, 1], k.pub.subarray(0, 31))], ['33 bytes', (k) => mk([0xed, 1], concat(k.pub, Uint8Array.of(0)))]]) await refuses(t, what, bad(f), { rules: ['P14.8', 'P5.3'], identity: true });
});

// ---------- P14.27–P14.29: entry shape, SCID, entry hash ----------
row('T14-086', 'another entry member, one missing, or not one proof', async (t) => {
  await refuses(t, 'an extra member', (w, a) => {
    const e = next(w.head, clone({ versionTime: new Date(Date.parse(w.head.versionTime) + 1000).toISOString(), parameters: {}, state: { ...w.head.state, operation: 'update', transitions: [] }, note: 'x' }), (doc) => proof(a.key, doc, a.ref().verificationMethod));
    w.entries.push(e); return e;
  }, { rules: 'P14.27' });
  await refuses(t, 'no parameters member', (w, a) => {
    const e = next(w.head, clone({ versionTime: new Date(Date.parse(w.head.versionTime) + 1000).toISOString(), state: { ...w.head.state, operation: 'update', transitions: [] } }), (doc) => proof(a.key, doc, a.ref().verificationMethod));
    w.entries.push(e); return e;
  }, { rules: 'P14.27' });
  for (const [what, f] of [['proof as an object', (p) => p[0]], ['two proofs', (p) => [p[0], p[0]]], ['no proof', () => []]]) await refuses(t, what, (w) => { const e = w.rename('x'); e.proof = f(e.proof); return e; }, { rules: ['P14.27', 'P14.8', 'P5.2'] });
});
row('T14-087', 'version numbers out of order', async (t) => {
  const renumber = (f) => (w, a) => w.rename('x', { sign: (doc) => { doc.versionId = f(doc.versionId); return proof(a.key, doc, a.ref().verificationMethod); } });
  for (const [what, n] of [['a number skipped', '4'], ['a number repeated', '2'], ['a leading zero', '03']]) await refuses(t, what, renumber((v) => v.replace(/^\d+/, n)), { rules: ['P14.27', 'P14.29'] });
  const author = webvh();
  await refusesGenesis(t, 'a genesis numbered 2', { author, sign: (doc) => { doc.versionId = doc.versionId.replace(/^1/, '2'); return proof(author.key, doc, author.ref().verificationMethod); } });
});
const multihash = (code, length, h) => (b) => base58.encode(concat(Uint8Array.of(code, length), h(b)));
const mh256 = multihash(0x12, 0x20, sha256), mh512 = multihash(0x13, 0x40, sha512);
/** A genesis or later entry whose hash is computed the way the case says. */
const hashedEntry = (n, over, body, sign, mh = mh256) => { const e = clone({ versionId: over, ...body }); e.versionId = `${n}-${mh(utf8(jcs(e)))}`; e.proof = [sign(e)]; return e; };
const report1 = (t, w, entry, history) => t.report(evidence(w, { logs: [[entry]], histories: [history] }));
row('T14-088', 'a SCID that does not match, or another state.id', async (t) => {
  const { author: a, world: w } = start({ edit: false });
  const sign = (doc) => proof(a.key, doc, a.ref().verificationMethod);
  const { versionId, proof: _, ...body } = clone(w.head);
  body.state.asset.name = 'Another name';
  t.rejected(await report1(t, w, hashedEntry(1, w.scid, body, sign), a), null, {}, 'a genesis changed after its SCID');
  const other = new World(a, { state: { id: `did:og:${w.scid}` } });
  t.rejected(await t.report(evidence(other)), other.head, { rules: ['P14.28', 'P3.1', 'P14.4'] }, 'another Original’s id in state.id');
});
row('T14-089', 'entry hashes over another predecessor, or another hash', async (t) => {
  const { author: a } = start();
  const by = (over, mh) => (w, author) => {
    const sign = (doc) => proof(author.key, doc, author.ref().verificationMethod);
    const state = { ...clone(w.head.state), operation: 'update', transitions: [] }; state.asset.name = 'x';
    const e = hashedEntry(3, over(w), { versionTime: new Date(Date.parse(w.head.versionTime) + 1000).toISOString(), parameters: {}, state }, sign, mh);
    w.entries.push(e); return e;
  };
  await accepts(t, 'the right hash', by((w) => w.head.versionId));
  await refuses(t, 'over the SCID', by((w) => w.scid), { rules: 'P14.29' });
  await refuses(t, 'over an earlier versionId', by((w) => w.entries[0].versionId), { rules: 'P14.29' });
  await refuses(t, 'a SHA-512 entry hash', by((w) => w.head.versionId, mh512), { rules: ['P14.29', 'P14.28'] });
  // A genesis whose SCID and entry hash are both SHA-512, consistent in every other way.
  const prelim = { versionId: '{SCID}', versionTime: '2026-02-01T00:00:00Z', parameters: { method: 'og:1.0-draft.1', scid: '{SCID}', updateKeys: [] }, state: clone(new World(a).prelim.state) };
  const scid = mh512(utf8(jcs(prelim)));
  const { versionId, ...body } = JSON.parse(JSON.stringify(prelim).replaceAll('{SCID}', scid)); void versionId;
  const g = hashedEntry(1, scid, body, (doc) => proof(a.key, doc, a.ref().verificationMethod), mh512);
  const r = await t.report(evidence({ did: `did:og:${scid}`, entries: [g], author: a, resources: new Map([['', utf8('version 1')]]) }));
  t.rejected(r, g, { rules: ['P14.28', 'P14.29'] }, 'a SHA-512 SCID');
});

// ---------- P14.13: limits ----------
/** The entry is past a limit: it is not accepted, and what is reported is the log before it (P7.7, P14.13). */
async function pastLimit(t, what, make) {
  const { author, world } = start(); const before = world.head.versionId; const entry = make(world);
  const r = await t.report(evidence(world, { histories: [author] }));
  t.ok(t.label(r, entry)?.status !== 'accepted', `${what} was accepted`); t.equal(r.checkpoint, before, `${what}: checkpoint`);
  t.axes(r, { history: ['limit-exceeded', 'invalid'] }, what); t.ok(r.axes?.state !== 'current', `${what}: state is current`);
}
row('T14-016', 'entries of 65,536 and 65,537 bytes', async (t) => {
  await accepts(t, '65,536 bytes', (w) => sized(w, 65536));
  await pastLimit(t, '65,537 bytes', (w) => sized(w, 65537));
  await pastLimit(t, '65,537 UTF-8 bytes in fewer UTF-16 units', (w) => sized(w, 65537, { fill: 'é' }));
  await later(t, '65,536 bytes, inscribed', (a) => sized(a.world, 65536), 'accepted');
  const a = anchored(); const e = sized(a.world, 65537); a.chain.publish(a.world, a.sat, [e]);
  const r = await t.report(a.chain.evidence(a.world));
  t.ok(t.label(r, e)?.status !== 'accepted', '65,537 bytes, inscribed, was accepted'); t.equal(r.checkpoint, a.world.entries.at(-2).versionId, '65,537 bytes, inscribed: checkpoint');
});
row('T14-062', 'supersedes with nine versionIds, or a repeated one', async (t) => {
  const forks = (count) => (w) => { const parent = w.entries[0]; const made = []; for (let i = 0; i < count; i++) made.push(w.rename(`fork ${i}`, { parent, push: false })); return made; };
  const run = async (what, count, names, ok) => {
    const { author: a, world: w } = start({ edit: false });
    const made = forks(count)(w);
    const e = w.entry((s) => { s.asset.name = 'joined'; s.supersedes = names(made.map((x) => x.versionId)); });
    const r = await t.report(evidence(w, { logs: [w.entries, ...made.map((m) => [w.entries[0], m])], histories: [a] }));
    if (ok) t.status(r, e, 'accepted', what); else t.ok(t.label(r, e)?.status !== 'accepted', `${what} was accepted`);
  };
  await run('nine', 9, (v) => v, false);
  await run('one repeated', 2, (v) => [v[0], v[1], v[0]], false);
  await run('two', 2, (v) => v, true);
});
row('T14-074', 'supersedes with eight versionIds', async (t) => {
  // Only a branch made of editor entries can be superseded (P6.9), so an editor writes all eight.
  const { author: a, world: w } = start({ edit: false }); const editor = webvh();
  const base = w.entry((s) => { s.asset.editors = [grant(editor, { name: true })]; });
  const made = Array.from({ length: 8 }, (_, i) => w.rename(`fork ${i}`, { parent: base, by: editor, editor: true, push: false }));
  const e = w.entry((s) => { s.asset.name = 'joined'; s.supersedes = made.map((x) => x.versionId); });
  const r = await t.report(evidence(w, { logs: [w.entries, ...made.map((m) => [w.entries[0], base, m])], histories: [a, editor] }));
  t.status(r, e, 'accepted'); t.equal(r.checkpoint, e.versionId, 'checkpoint'); t.verified(r, 'the superseding entry');
});
row('T14-073', '32 and 33 grants', async (t) => {
  const many = (n) => (w) => { const signers = Array.from({ length: n }, () => webvh()); return { entry: w.entry((s) => { s.asset.editors = signers.map((x) => grant(x, { name: true })); }) }; };
  await accepts(t, '32 grants', many(32)); await refuses(t, '33 grants', many(33), { rules: ['P14.13', 'P5.15'] });
});
