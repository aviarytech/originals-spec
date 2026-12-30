// Part 12: CBOR, sat identifiers, keys and signatures.
import { rule } from '../lib/harness.mjs';
import { base58, base64urlnopad, cbor, Chain, clone, concat, edKey, longBase58, Original, prove, signedBytes, utf8, Website } from '../lib/make.mjs';
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { accepted, named, onChain, plain, refused } from './_kit.mjs';

// ---------- 12.2 ----------
const swap = (bytes, from, to) => { const i = Buffer.from(bytes).indexOf(Buffer.from(from)); if (i < 0) throw new Error('nothing to replace'); return concat(bytes.subarray(0, i), to, bytes.subarray(i + from.length)); };
const hex = (s) => new Uint8Array(Buffer.from(s.replaceAll(' ', ''), 'hex'));
/** `value` is what a careless decoder would read, so the entry is hashed and signed with it. */
const wrong = (title, value, write) => rule('12.2', title, async (t) => {
  const { chain, o, sat } = named({ state: { metadata: { x: value } } }), good = cbor({ entries: clone(o.entries) }), from = concat(cbor('x'), cbor(value));
  chain.inscribe(sat, o.entries, { fields: { metadata: write.whole ? write.whole(good) : swap(good, from, concat(cbor('x'), write)) } });
  t.is(await onChain(t, chain, o, { what: 'as written here' }), 'bitcoin', null); chain.inscribe(sat, o.entries); t.is(await onChain(t, chain, o, { what: 'written well' }), 'bitcoin.sat', sat);
});
wrong('a whole number that is not in its shortest form', 5, hex('1805'));
wrong('a larger number that is not in its shortest form', 300, hex('1a 0000012c'));
wrong('a text whose length is not in its shortest form', 'ab', hex('7802 6162'));
wrong('a list whose length is not in its shortest form', [1], hex('9801 01'));
wrong('a map whose length is not in its shortest form', { a: 1 }, hex('b801 6161 01'));
wrong('a text of indefinite length', 'ab', hex('7f 6161 6162 ff'));
wrong('a list of indefinite length', [1], hex('9f 01 ff'));
wrong('a map of indefinite length', { a: 1 }, hex('bf 6161 01 ff'));
wrong('a number written as a float', 5, hex('f9 4500'));
wrong('a number written as a long float', 5, hex('fb 4014000000000000'));
wrong('a number written as a tagged big number', 5, hex('c2 41 05'));
wrong('a tag around a text', 'ab', hex('d9 d9f7 626162'));
wrong('a byte string', 'ab', hex('42 6162'));
wrong('undefined for null', null, hex('f7'));
wrong('true written in two bytes', true, hex('f8 15'));
wrong('a repeated key', { a: 1 }, hex('a2 6161 02 6161 01'));
wrong('a key that is a number', { 1: 1 }, hex('a1 01 01'));
wrong('bytes after the map', 1, { whole: (b) => concat(b, Uint8Array.of(0xf6)) });
wrong('a second map after the first', 1, { whole: (b) => concat(b, Uint8Array.of(0xa0)) });
wrong('a map that is cut short', 1, { whole: (b) => b.subarray(0, -1) });
wrong('text that is not UTF-8', '\ufffd', hex('61 ff'));
rule('12.2', 'every kind of value that is allowed', async (t) => {
  const { chain, o, sat } = named({ state: { metadata: { a: [0, 23, 24, 255, 256, 65535, 65536, 4294967295, 4294967296, 9007199254740991, -1, -24, -25, -256, -257, -9007199254740991, true, false, null, '', 'é🌊', [], {}], long: 'x'.repeat(70_00) } } });
  chain.inscribe(sat, o.entries); t.is(await onChain(t, chain, o), 'bitcoin.sat', sat);
});
rule('12.2', 'members in any order', async (t) => {
  const { chain, o, sat } = named(), turn = (v) => (Array.isArray(v) ? v.map(turn) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().reverse().map((k) => [k, turn(v[k])])) : v);
  chain.inscribe(sat, o.entries, { fields: { metadata: cbor({ entries: turn(o.entries) }) } }); t.is(await onChain(t, chain, o), 'bitcoin.sat', sat);
});

rule('3.2', 'an inscription whose entry breaks the rules on numbers or nesting', async (t) => {
  const deep = (n) => { let v = {}; while (n--) v = { a: v }; return v; };
  for (const [what, value, written] of [['one more than the largest number', 9007199254740992, hex('1b 0020000000000000')], ['one less than the smallest number', -9007199254740992, hex('3b 001fffffffffffff')], ['nested too deep', deep(64)]]) {
    const { chain, o, sat } = named({ state: { metadata: { x: value } } }), shown = clone(o.entries); if (written) shown[0].state.metadata.x = 'here';
    const metadata = cbor({ entries: shown }); chain.inscribe(sat, [], { fields: { metadata: written ? swap(metadata, cbor('here'), written) : metadata } });
    t.is(await onChain(t, chain, o, { result: 'invalid', what }), 'bitcoin', null, what);
  }
});

// ---------- 12.3 ----------
for (const [v, title] of [['0100', 'a sat with a zero in front'], ['2099999997690000', 'one more than the last sat'], ['99999999999999999999999', 'a number far over the last sat'], ['main:5', 'a network by a name that is not used'], ['reg:05', 'a zero in front on a test network'], ['REG:5', 'a network in capitals'], ['+5', 'a sign'], ['5/0', 'an identity version'], ['', 'no number'], ['5 ', 'a space at the end'], ['５', 'a digit outside ASCII']]) rule('12.3', title, async (t) => { await onChain(t, new Chain(), plain({ state: { btc: `did:btco:${v}` } }), { result: 'invalid' }); });
rule('12.3', 'the first and the last sat, and each test network', async (t) => { for (const s of ['0', '2099999997689999', 'sig:0', 'test:12', 'reg:2099999997689999']) await onChain(t, new Chain(), plain({ state: { btc: `did:btco:${s}` } }), { what: s }); });

// ---------- 12.4 ----------
/** Changes how one signature is written: `n` 0 for Ed25519, 1 for ML-DSA-44. */
const written = (n, change) => () => { const a = new Website(); return new Original(a, { proofs: (e) => a.sign(e).map((p, i) => (i === n ? { ...p, proofValue: change(p.proofValue, e, a) } : p)) }); };
const raw = (v) => (v[0] === 'z' ? base58 : base64urlnopad).decode(v.slice(1));
const ORDER = 2n ** 252n + 27742317777372353535851937790883648493n;
const toInt = (b) => BigInt('0x' + Buffer.from(b).reverse().toString('hex')), toBytes = (n) => Uint8Array.from(Buffer.from(n.toString(16).padStart(64, '0'), 'hex').reverse());
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
refused('12.4', [
  ['an Ed25519 signature in base64url', written(0, (v) => 'u' + base64urlnopad.encode(raw(v)))],
  ['an Ed25519 signature in hexadecimal', written(0, (v) => 'f' + Buffer.from(raw(v)).toString('hex'))],
  ['an Ed25519 signature with a letter that base58btc leaves out', written(0, (v) => v.replace(/.$/, '0'))],
  ['an Ed25519 signature with a letter that base58btc leaves out, where a program that reads it as -1 sees the right number', () => {
    for (;;) { let hit = false; const o = written(0, (v) => v.replace(/([1-9A-HJ-NP-Za-km-y])z/, (_, c) => { hit = true; return BASE58[BASE58.indexOf(c) + 1] + '0'; }))(); if (hit) return o; }
  }],
  ['an Ed25519 signature with a zero byte in front', written(0, (v) => 'z1' + v.slice(1))],
  ['an Ed25519 signature that is a byte short', written(0, (v) => 'z' + base58.encode(raw(v).subarray(0, 63)))],
  ['an Ed25519 signature with a byte more', written(0, (v) => 'z' + base58.encode(concat(raw(v), Uint8Array.of(0))))],
  ['an Ed25519 signature whose second half is not in its lowest form', written(0, (v) => { const b = raw(v); return 'z' + base58.encode(concat(b.subarray(0, 32), toBytes(toInt(b.subarray(32)) + ORDER))); })],
  ['an ML-DSA-44 signature in base58btc', written(1, (v) => 'z' + longBase58(raw(v)))],
  ['an ML-DSA-44 signature with padding', written(1, (v) => `${v}=`)],
  ['an ML-DSA-44 signature with a line feed in it', written(1, (v) => `${v.slice(0, 100)}\n${v.slice(100)}`)],
  ['an ML-DSA-44 signature with a full stop in it', written(1, (v) => `${v.slice(0, 100)}.${v.slice(100)}`)],
  ['an ML-DSA-44 signature in ordinary base64', () => { for (;;) { const o = written(1, (v) => v.replaceAll('-', '+').replaceAll('_', '/'))(); if (/[+/]/.test(o.last.proof[1].proofValue)) return o; } }],
  ['an ML-DSA-44 signature with unused bits that are not zero', written(1, (v) => v.slice(0, -1) + ALPHABET[ALPHABET.indexOf(v.at(-1)) + 1])],
  ['an ML-DSA-44 signature that is a byte short', written(1, (v) => 'u' + base64urlnopad.encode(raw(v).subarray(0, -1)))],
  ['an ML-DSA-44 signature with a byte more', written(1, (v) => 'u' + base64urlnopad.encode(concat(raw(v), Uint8Array.of(0))))],
  ['an ML-DSA-44 signature made with a context', written(1, (_, e, a) => { const { proofValue, ...options } = prove(a.pq, e, a.id(a.pq)); void proofValue; return 'u' + base64urlnopad.encode(ml_dsa44.sign(signedBytes(options, e), a.pq.secret, { context: utf8('originals') })); })],
  ['a proof over the entry before the proof options', written(0, (_, e, a) => { const { proofValue, ...options } = prove(a.ed, e, a.id(a.ed)); void proofValue; const b = signedBytes(options, e); return 'z' + base58.encode(ed25519.sign(concat(b.subarray(32), b.subarray(0, 32)), a.ed.secret)); })],
]);
/** An author whose document writes one key in another way. */
const listed = (n, change) => () => new Original(new Website({ document: (d) => { const m = d.verificationMethod[n]; change(m, d); return d; } }));
const keyBytes = (m) => raw(m.publicKeyMultibase);
refused('12.4', [
  ['an Ed25519 key that is not a Multikey', listed(0, (m) => { m.type = 'Ed25519VerificationKey2020'; })],
  ['an ML-DSA-44 key that is not a Multikey', listed(1, (m) => { m.type = 'JsonWebKey'; })],
  ['an Ed25519 key with the prefix of another kind', listed(0, (m) => { m.publicKeyMultibase = 'z' + base58.encode(concat(Uint8Array.of(0xec, 0x01), keyBytes(m).subarray(2))); })],
  ['an Ed25519 key without a prefix', listed(0, (m) => { m.publicKeyMultibase = 'z' + base58.encode(keyBytes(m).subarray(2)); })],
  ['an Ed25519 key in base64url', listed(0, (m) => { m.publicKeyMultibase = 'u' + base64urlnopad.encode(keyBytes(m)); })],
  ['an Ed25519 key with a byte more', listed(0, (m) => { m.publicKeyMultibase = 'z' + base58.encode(concat(keyBytes(m), Uint8Array.of(0))); })],
  ['an ML-DSA-44 key in base58btc', listed(1, (m) => { m.publicKeyMultibase = 'z' + longBase58(keyBytes(m)); })],
  ['an ML-DSA-44 key with the prefix of ML-DSA-65', listed(1, (m) => { const b = keyBytes(m).slice(); b[0] += 1; m.publicKeyMultibase = 'u' + base64urlnopad.encode(b); })],
  ['an ML-DSA-44 key that is a byte short', listed(1, (m) => { m.publicKeyMultibase = 'u' + base64urlnopad.encode(keyBytes(m).subarray(0, -1)); })],
]);
/** A point that multiplies to nothing makes one signature good for every entry. */
const weak = (point) => () => {
  const a = new Website({ document: (d) => { d.verificationMethod[0].publicKeyMultibase = 'z' + base58.encode(concat(Uint8Array.of(0xed, 0x01), point)); return d; } });
  return new Original(a, { proofs: (e) => { const [x, y] = a.sign(e); return [{ ...x, proofValue: 'z' + base58.encode(concat(point, new Uint8Array(32))) }, y]; } });
};
const ONE = concat(Uint8Array.of(1), new Uint8Array(31));
/** A signature by the author's own key whose first half is a point of small order. The sum still works out, so only the rule refuses it. */
const smallFirstHalf = () => { const a = new Website(); return new Original(a, { proofs: (e) => a.sign(e).map((p, i) => {
  if (i) return p;
  const { proofValue, ...options } = p, key = ed25519.utils.getExtendedPublicKey(a.ed.secret), k = toInt(sha512(concat(ONE, ed25519.getPublicKey(a.ed.secret), signedBytes(options, e)))); void proofValue;
  return { ...options, proofValue: 'z' + base58.encode(concat(ONE, toBytes((k * key.scalar) % ORDER))) };
}) }); };
refused('12.4', [
  ['an Ed25519 signature that starts with a point of small order', smallFirstHalf],
  ['an Ed25519 key of small order', weak(ONE)],
  ['an Ed25519 key of small order that is not written in its lowest form', weak(concat(Uint8Array.of(0xee), new Uint8Array(30).fill(0xff), Uint8Array.of(0x7f)))],
]);
accepted('12.4', [['an author with more keys than two', () => { const a = new Website(); a.list({ 'key-0': edKey(), ...a.keys }); a.signers = [a.keys['key-1'], a.keys['pq-1']]; return new Original(a); }]]);
