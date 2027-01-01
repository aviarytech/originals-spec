// Reads what a program writes, and compares it with the rules. It shares the hash
// steps with make.mjs, which every run tries on the example in the specification.
import { ed25519 } from '@noble/curves/ed25519.js';
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { base58, base64urlnopad, BEGIN, clone, COMMENT, concat, digest, END, fingerprint, jcs, METHOD, signedBytes, SUITE, text, utf8 } from './make.mjs';

const same = (a, b) => jcs(a ?? null) === jcs(b ?? null);
/** JSON as 3.2 wants it written: no member twice, no broken Unicode, and whole numbers only. `JSON.parse` lets all of these through. */
export function strict(s) {
  const v = JSON.parse(s), no = (why) => { throw new Error(`3.2: ${why}`); }, tokens = s.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g), open = [];
  for (const [i, k] of tokens.entries()) {
    if (k === '{' || k === '[') open.push(new Set()); else if (k === '}' || k === ']') open.pop();
    else if (k[0] === '"') { const w = JSON.parse(k); if (/\p{Surrogate}/u.test(w)) no('broken Unicode'); if (tokens[i + 1] === ':') { if (open.at(-1).has(w)) no(`the member ${w} is there twice`); open.at(-1).add(w); } }
    else if (/^[-\d]/.test(k) && (!/^-?\d+$/.test(k) || k === '-0' || !Number.isSafeInteger(Number(k)))) no(`the number ${k}`);
  }
  return v;
}
/** The entries of a did.jsonl, or a reason why it is not one (3.1, 3.2). */
export function readLog(bytes) {
  const all = new TextDecoder('utf-8', { fatal: true }).decode(bytes); if (!all.endsWith('\n')) throw new Error('3.1: the last line has no line feed');
  return all.slice(0, -1).split('\n').map((l, i) => { try { return strict(l); } catch (e) { throw new Error(`entry ${i + 1}: ${e.message}`); } });
}
/**
 * The last entry of a log that a program wrote after `before`, the entries it
 * was given. `state` is the state it should have, without the author's version.
 */
export function judgeEntry(t, bytes, { before = [], author, state, end = false, from, to }) {
  let log; try { log = readLog(bytes); } catch (e) { t.ok(false, `the log cannot be read: ${e.message}`); return null; }
  if (!t.equal(log.length, before.length + 1, 'the number of entries')) return null;
  for (const [i, e] of before.entries()) t.ok(same(e, log[i]), `entry ${i + 1}, which was there before, has changed`);
  const e = log.at(-1), first = !before.length, { proof, ...body } = e, now = Date.parse(e.versionTime);
  t.equal(Object.keys(e).sort(), ['parameters', 'proof', 'state', 'versionId', 'versionTime'], '3.3: the members of the entry');
  const scid = first ? e.parameters?.scid : before[0].parameters.scid;
  t.equal(e.parameters, first ? { method: METHOD, scid } : end ? { deactivated: true } : {}, '3.3: the parameters');
  t.ok(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/.test(e.versionTime) && now >= from - 2000 && now <= to + 2000, `3.3: the time ${e.versionTime} is not the present time`);
  if (!first) t.ok(now > Date.parse(before.at(-1).versionTime), '3.3: the time is not later than the one before');
  if (first) t.equal(scid, fingerprint(JSON.parse(JSON.stringify({ ...body, versionId: '{SCID}' }).replaceAll(scid, '{SCID}'))), '3.5: the scid');
  t.equal(e.versionId, `${log.length}-${fingerprint({ ...body, versionId: first ? scid : before.at(-1).versionId })}`, '3.6: the versionId');
  t.equal(e.state, { ...clone(typeof state === 'function' ? state(e.state ?? {}) : state), id: `did:og:${scid}`, author: { did: author.did, versionId: author.versionId } }, '5.1: the state');
  t.ok(!JSON.stringify(e).includes('{SCID}'), '3.5: the placeholder is still there');
  t.ok(utf8(jcs(e)).length <= 65_536, 'part 10: the entry is over its limit');
  // 4.3, 12.4
  if (!t.ok(Array.isArray(proof) && proof.length === 2, '4.3: the entry does not have two proofs')) return e;
  for (const k of author.signers) {
    const suite = k.pq ? SUITE.pq : SUITE.ed, p = proof.find((x) => x.cryptosuite === suite); if (!t.ok(p, `4.3: no proof uses ${suite}`)) continue;
    const { proofValue, ...options } = p; t.equal(options, { type: 'DataIntegrityProof', cryptosuite: suite, verificationMethod: author.id(k), proofPurpose: 'assertionMethod' }, '4.3: the members of a proof');
    let good = false; try { const sig = (k.pq ? base64urlnopad : base58).decode(proofValue.slice(1)), m = signedBytes(options, body); good = proofValue[0] === (k.pq ? 'u' : 'z') && (k.pq ? ml_dsa44.verify(sig, m, k.pub) : ed25519.verify(sig, m, k.pub, { zip215: false })); } catch { /* not a signature */ }
    t.ok(good, `12.4: the ${suite} signature is not valid`);
  }
  return e;
}
/** A file that a program added a log block to, against the only bytes that 12.6 allows. An entry's own line may be written in more ways than one. */
export function judgeBlock(t, made, file, type, entries) {
  const comment = COMMENT.includes(type), head = `\n${comment ? '<!--\n' : ''}${BEGIN}\n`, tail = `${END}\n${comment ? '-->\n' : ''}`;
  if (!t.ok(same([...made.subarray(0, file.length)], [...file]), '6.1: the file itself has changed')) return;
  const block = text(made.subarray(file.length)); if (!t.ok(block.startsWith(head) && block.endsWith(tail), '12.6: the lines around the entries are not as they should be')) return;
  const lines = block.slice(head.length, -tail.length).split('\n'); t.equal(lines.pop(), '', '12.6: the end of the last entry'); if (!t.equal(lines.length, entries.length, '12.6: the number of entries')) return;
  for (const [i, l] of lines.entries()) { t.ok(!/[^\x20-\x7e]|[<>]|--/.test(l), `12.6: line ${i + 1} has a character that it must not hold`); let e; try { e = strict(l); } catch { /* not an entry */ } t.ok(e && same(e, entries[i]), `12.6: line ${i + 1} is not entry ${i + 1}`); }
}
/** CBOR by the strict rules of 12.2. */
export function readCbor(b) {
  let at = 0; const no = (why) => { throw new Error(`12.2: ${why}`); }, take = (n) => { if (at + n > b.length) no('it is cut short'); return b.subarray(at, (at += n)); };
  const item = () => {
    const [h] = take(1), kind = h >> 5, i = h & 31; if (kind === 7) return { 20: false, 21: true, 22: null }[i] ?? (i === 22 ? null : no('a value of a kind that is not allowed'));
    if (i > 27) no('a length that is not definite'); let n = i; if (i > 23) { const size = 1 << (i - 24); n = Number(take(size).reduce((v, x) => v * 256n + BigInt(x), 0n)); if (n < (size === 1 ? 24 : 256 ** (size / 2))) no('a number that is not in its shortest form'); }
    if (kind === 0) return n; if (kind === 1) return -1 - n; if (kind === 3) return new TextDecoder('utf-8', { fatal: true }).decode(take(n)); if (kind === 4) return Array.from({ length: n }, item);
    if (kind !== 5) no('a value of a kind that is not allowed'); const o = {}; while (n--) { const k = item(); if (typeof k !== 'string' || Object.hasOwn(o, k)) no('a key that is not text, or is there twice'); o[k] = item(); } return o;
  };
  const v = item(); if (at !== b.length) no('something after the map'); return v;
}
/** Every inscription that a program would make, against 12.1, 8.3 and part 10. `entries` are the ones that they should hold together, in order. */
export function judgeInscriptions(t, made, { sat, entries, file = null }) {
  const held = made.flatMap((i, n) => {
    const what = `inscription ${n + 1}`, metadata = concat(...i.metadata); t.equal(i.sat, sat, `${what}: the sat`); t.equal(i.metaprotocol, 'og', `12.1: the metaprotocol of ${what}`); t.equal(i.others ?? [], [], `12.1: other fields of ${what}`);
    t.ok(i.metadata.every((p) => p.length <= 520), `12.1: ${what} has a push of more than 520 bytes`); t.ok(metadata.length + (i.body?.length ?? 0) <= 350_000, `part 10: ${what} is over its limit`);
    let v; try { v = readCbor(metadata); } catch (e) { t.ok(false, `${what}: ${e.message}`); return []; }
    t.equal(Object.keys(v ?? {}), ['entries'], `12.1: the members of the metadata of ${what}`); const es = v?.entries ?? [], last = es.at(-1)?.state; if (!t.ok(last?.btc === sat, `8.3: the last entry of ${what} does not name the sat`)) return es;
    t.equal(i.contentType ?? null, i.body ? last.resource.mediaType : null, `12.1: the content type of ${what}`); if (i.body) t.ok(digest(i.body) === last.resource.digest, `12.1: the body of ${what} is not the file that its last entry names`); return es;
  });
  t.ok(same(held, entries), `8.3: together they hold ${held.length} entries, and not the ${entries.length} that should follow`);
  if (file) t.ok(made.at(-1)?.body && same([...made.at(-1).body], [...file]), 'the file is not in the last inscription');
}
