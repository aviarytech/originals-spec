// Section 14, part two: inscription metadata, index reads and the published vectors.
import { row, World, Chain, anchored, anchors, noAnchor, later, evidence, webvh, clone, jcs, concat, utf8, input, digest, encode, Raw, float, freshSat, btcoDid, publication, bundle, bundleEvidence, grant, proof, zip, PROFILE, OBTAINED } from './_kit.mjs';
import { sameReport, sameResult } from '../lib/harness.mjs';
import { vector, NAMES, priorFormatLog, jsonOf, bytesOf } from '../lib/vectors.mjs';
import { parseEnvelope } from '../../vectors/tools/verify-lib.mjs';
import { envelope } from '../../vectors/tools/lib.mjs';

/** Publish an anchoring publication whose metadata bytes the case makes from the valid object. */
const raw = (make) => ({ publish: { envelope: {}, metadata: (m) => new Raw(make(m, encode)) } });
const withData = (data, options = {}) => ({ before: (w) => w.entry((s) => { s.asset.metadata = data; }), ...options });
/** The metadata object with asset.metadata of the second entry written as these CBOR bytes. */
const dataAs = (bytes) => (m) => { const c = clone(m); const swap = c.entries[1].state.asset; swap.metadata = '\u0000slot'; const slot = encode('\u0000slot'); const whole = Buffer.from(encode(c)); const at = whole.indexOf(Buffer.from(slot)); return concat(whole.subarray(0, at), bytes, whole.subarray(at + slot.length)); };
const cb = (...b) => Uint8Array.from(b);

row('T14-002', 'metadata that is not one well-formed CBOR item', async (t) => {
  await anchors(t, 'the unbroken metadata', raw((m, e) => e(m)));
  await noAnchor(t, 'cut short', raw((m, e) => e(m).subarray(0, -1)));
  await noAnchor(t, 'bytes after the item', raw((m, e) => concat(e(m), cb(0xf6))));
  await noAnchor(t, 'JSON text in place of CBOR', raw((m) => utf8(jcs(m))));
  await noAnchor(t, 'a reserved length', raw((m, e) => concat(cb(0xbc), e(m).subarray(1))));
});
row('T14-003', 'metadata that is an array, or holds another member', async (t) => {
  await noAnchor(t, 'an array of entries', { publish: { metadata: (m) => m.entries } });
  await noAnchor(t, 'another member', { publish: { metadata: (m) => ({ ...m, note: 'x' }) } });
  await noAnchor(t, 'no entries', { publish: { metadata: () => ({}) } });
});
row('T14-007', 'CBOR the mapping does not use', async (t) => {
  const a1 = { a: 1 };
  await anchors(t, 'the same data as plain CBOR', withData(a1, raw(dataAs(cb(0xa1, 0x61, 0x61, 1)))));
  for (const [what, bytes, value] of [
    ['a tag', cb(0xa1, 0x61, 0x61, 0xc1, 1), a1], ['an indefinite-length map', cb(0xbf, 0x61, 0x61, 1, 0xff), a1], ['a duplicate key', cb(0xa2, 0x61, 0x61, 1, 0x61, 0x61, 1), a1],
    ['a map key that is not text', cb(0xa1, 1, 1), { 1: 1 }], ['a byte string', cb(0xa1, 0x61, 0x61, 0x41, 0x62), { a: 'b' }], ['an indefinite-length string', cb(0xa1, 0x61, 0x61, 0x7f, 0x61, 0x62, 0xff), { a: 'b' }], ['an indefinite-length array', cb(0xa1, 0x61, 0x61, 0x9f, 1, 0xff), { a: [1] }],
  ]) await noAnchor(t, what, withData(value, raw(dataAs(bytes))));
});
const number = (n, bytes) => withData({ n }, raw(dataAs(concat(cb(0xa1, 0x61, 0x6e), bytes))));
row('T14-008', 'a non-integer number as each float width', async (t) => {
  for (const width of [16, 32, 64]) await anchors(t, `1.5 in ${width} bits`, number(1.5, float(1.5, width)));
  await anchors(t, '0.1 in 64 bits', number(0.1, float(0.1, 64)));
});
row('T14-009', 'floats that are not finite, negative zero, or past the bound', async (t) => {
  for (const [what, n, bytes] of [['NaN', 0, cb(0xf9, 0x7e, 0)], ['infinity', 0, cb(0xf9, 0x7c, 0)], ['negative zero', 0, cb(0xf9, 0x80, 0)], ['2^53 as a float', 9007199254740992, float(9007199254740992)], ['2^53 as an integer', 9007199254740992, cb(0x1b, 0, 0x20, 0, 0, 0, 0, 0, 0)]]) await noAnchor(t, what, number(n, bytes));
  await anchors(t, 'zero', number(0, cb(0)));
});
row('T14-010', 'metadata over several pushes', async (t) => { for (const chunk of [100, 520, 1]) await anchors(t, `pushes of ${chunk} bytes`, { publish: { envelope: { chunk } } }); });
row('T14-011', 'key order in the CBOR map does not matter', async (t) => {
  await anchors(t, 'every map reversed', { publish: { keyOrder: (k) => [...k].reverse() } });
  await noAnchor(t, 'a value changed after signing', { publish: { metadata: (m) => { const c = clone(m); c.entries[1].state.asset.name = 'Changed'; return c; } } });
});
row('T14-092', 'metadata over 520 bytes, and a later inscription on the sat', async (t) => {
  const a = await anchors(t, 'the anchoring publication', { before: (w) => { w.edit('v2'); w.edit('v3'); } });
  const e = a.world.rename('after'); a.chain.publish(a.world, a.sat, [e]);
  const r = await t.report(a.chain.evidence(a.world)); t.status(r, e, 'accepted'); t.equal(r.checkpoint, e.versionId, 'checkpoint');
});
/** Swap an inscription's envelope and give both evidence sets, everything else the same. */
const swapped = (a, index, envelopeBytes) => {
  const tip = a.chain.tip(); const before = a.chain.evidence(a.world, { tip });
  a.chain.sats.get(a.sat)[index].envelope = envelopeBytes;
  return [before, a.chain.evidence(a.world, { tip })];
};
const legacySigners = (a) => publication(a.world, a.world.entries, { metadata: (m) => ({ ...m, signers: { [a.author.did]: a.author.entries } }) })[0];
row('T14-103', 'the `signers` member of an early mainnet inscription', async (t) => {
  const chain = new Chain({ network: 'mainnet', height: 977149 });
  const a = anchored({ chain }); t.equal(chain.sats.get(a.sat)[0].height, 977150, 'the block the case builds');
  const [before, after] = swapped(a, 0, legacySigners(a));
  const x = await t.report(before), y = await t.report(after);
  t.axes(x, { bitcoin: 'anchored', outcome: 'verified' }, 'without it'); t.ok(sameResult(x, y), 'the report changes when `signers` is present');
  // Never evidence: with the author's log left out, the member does not stand in for it.
  const r = await t.report(chain.evidence(a.world, { histories: [] }));
  t.axes(r, { identity: 'incomplete' }, 'the author’s log only in `signers`');
});
row('T14-106', 'a `signers` member anywhere else', async (t) => {
  const metadata = (m) => ({ ...m, signers: {} });
  await noAnchor(t, 'on regtest', { publish: { metadata } });
  for (const network of ['signet', 'testnet']) await noAnchor(t, `on ${network}`, { chain: new Chain({ network }), publish: { metadata } });
  await noAnchor(t, 'on mainnet after block 977,150', { chain: new Chain({ network: 'mainnet', height: 977150 }), publish: { metadata } });
});

// ---------- P14.25: index reads ----------
const badRead = async (t, what, change, { ok = false } = {}) => {
  const a = anchored(); const r = await t.report(a.chain.evidence(a.world, { reads: { [a.sat]: { change } } }));
  if (ok) return [a, r];
  t.diagnostic(r, 'input-unusable', { kind: 'input', id: `sat-${a.sat}.json` }, 'P7.17'); t.ok(r.axes?.bitcoin !== 'anchored', `${what}: anchored from an unusable read`);
  return [a, r];
};
row('T14-099', 'confirmations that do not follow from the tip', async (t) => {
  for (const d of [-1, 1]) await badRead(t, `off by ${d}`, (r) => { r.inscriptions[0].confirmations += d; return r; });
});
row('T14-100', 'a listed inscription with no input', async (t) => {
  const a = anchored(); const e = a.world.rename('after'); const [id] = a.chain.publish(a.world, a.sat, [e]);
  const r = await t.report(a.chain.evidence(a.world, { unread: [id] }));
  t.diagnostic(r, 'anchoring-sat-not-read', { kind: 'sat', id: btcoDid(a.sat) }, 'P9.17');
});
row('T14-108', 'the holder an index read gives', async (t) => {
  const zeros = '0'.repeat(64), tx = 'ab'.repeat(32);
  for (const [what, holder] of [['an address alone', { address: 'bcrt1qexample' }], ['a zero transaction id', { address: null, outpoint: `${zeros}:0` }], ['the unbound sentinel', { address: null, outpoint: `${zeros}:4294967295` }], ['a leading zero in the index', { address: null, outpoint: `${tx}:01` }], ['upper case', { address: null, outpoint: `${tx.toUpperCase()}:0` }], ['an index past 32 bits', { address: null, outpoint: `${tx}:4294967296` }], ['no index', { address: null, outpoint: tx }]]) await badRead(t, what, (r) => ({ ...r, holder }));
  const [, b] = await badRead(t, 'no address', (r) => ({ ...r, holder: { address: null, outpoint: `${tx}:1` } }), { ok: true });
  t.axes(b, { bitcoin: 'anchored', outcome: 'verified' }, 'an outpoint with no address'); t.equal(b.bitcoin?.holder?.outpoint, `${tx}:1`, 'outpoint'); t.equal(b.bitcoin?.holder?.address, null, 'address');
  const [, c] = await badRead(t, 'no holder', (r) => ({ ...r, holder: null }), { ok: true });
  t.axes(c, { bitcoin: 'anchored', outcome: 'verified' }, 'no holder'); t.equal(c.bitcoin?.holder?.outpoint, null, 'no holder: outpoint'); t.equal(c.bitcoin?.holder?.address, null, 'no holder: address');
});
row('T14-096', 'an input whose bytes do not match its digest', async (t) => {
  const a = webvh(); const w = new World(a); w.edit('v2'); const e = evidence(w);
  const i = e.inputs.findIndex((x) => x.kind === 'resource'); e.inputs[i] = { ...e.inputs[i], bytes: utf8('other bytes') };
  const r = await t.adapter.verify(e); // the harness's own digest check does not apply to a set that states a wrong one
  t.diagnostic(r, 'input-unusable', { kind: 'input', id: e.inputs[i].source }, 'P7.17');
  t.diagnostic(r, 'resource-missing', undefined, 'P7.4');
});
row('T14-107', 'signer logs from a URL and from a bundle', async (t) => {
  const a = webvh(), b = webvh(); const w = new World(a); w.entry((s) => { s.asset.editors = [grant(b, { name: true })]; }); w.rename('x', { by: b, editor: true });
  const source = `https://${b.domain}/.well-known/did.jsonl`;
  const set = bundleEvidence(w, bundle(w), { signers: [a], extra: [input('signer-history', source, utf8(b.log()), { did: b.did })] });
  set.signerHistories.push({ did: b.did, source, obtained: '2026-03-02T00:00:00Z' });
  const r = await t.report(set); t.verified(r);
  const of = (s) => r.signers?.find((x) => x.did === s.did);
  t.equal(of(a)?.source, 'bundle', 'the author’s source'); t.equal(of(a)?.obtained, OBTAINED, 'the author’s time');
  t.equal(of(b)?.source, source, 'the editor’s source'); t.equal(of(b)?.obtained, '2026-03-02T00:00:00Z', 'the editor’s time');
});

// ---------- P14.1: another method value ----------
row('T14-085', 'a log, bundle or inscription of another method value', async (t) => {
  const unsupported = async (what, e) => { const r = await t.report(e); t.equal(r.axes, { outcome: 'unsupported' }, `${what}: axes`); t.ok(!r.entries?.length && !r.signers?.length && !r.diagnostics?.length, `${what}: something else is reported`); };
  const old = { parameters: { method: 'originals:1.0', scid: '{SCID}', updateKeys: [] } };
  const a = webvh(); const w = new World(a, old);
  await unsupported('a log', evidence(w)); await unsupported('a bundle', bundleEvidence(w, bundle(w, { manifest: { profile: 'originals:1.0' } })));
  const x = anchored({ world: old }); await unsupported('an inscription', x.chain.evidence(x.world));
  const p = priorFormatLog();
  await unsupported('the mainnet Original of 1 November 2026', { original: p.did, checkpoint: null, inputs: [input('log', 'prior.jsonl', p.bytes)], signerHistories: [], network: null, tip: null, depth: null });
});

// ---------- P14.26: the vectors ----------
const differences = (got, want) => Object.keys({ ...want, ...got }).filter((k) => !sameReport({ diagnostics: [], ...{ [k]: got[k] ?? null } }, { diagnostics: [], ...{ [k]: want[k] ?? null } }));
const matches = async (t, name) => {
  const { evidence: e, expected } = vector(name); const r = await t.report(e);
  t.ok(sameReport(r, expected), `${name}: the report differs in ${differences(r, expected).map((k) => `${k} (${jcs(r[k] ?? null).slice(0, 160)})`).join(', ')}`);
  return r;
};
row('T14-075', 'every published vector', async (t) => { for (const n of NAMES) await matches(t, n); });
row('T14-091', 'the genesis vector', async (t) => {
  await matches(t, 'genesis');
});
row('T14-102', 'the bitcoin vector, from its evidence set alone', async (t) => { const r = await matches(t, 'bitcoin'); t.axes(r, { bitcoin: 'anchored' }); });
row('T7-067', 'loose evidence that is complete', async (t) => { const r = await matches(t, 'genesis'); t.axes(r, { offline: 'self-contained' }); t.equal(r.diagnostics, [], 'diagnostics'); });
row('T7-068', 'loose evidence missing one resource version', async (t) => {
  const r = await matches(t, 'missing-resource'); t.axes(r, { availability: 'partial', offline: 'needs-external', outcome: 'verified' }); t.ok(r.diagnostics?.length === 1 && r.diagnostics[0].code === 'resource-missing', 'not one resource-missing diagnostic');
});
row('T14-097', 'the bitcoin vector re-encoded with other key orders', async (t) => {
  const { evidence: e } = vector('bitcoin'); const first = await t.report(e);
  const orders = { reversed: (k) => [...k].reverse(), rotated: (k) => [...k.slice(1), ...k.slice(0, 1)] };
  for (const [what, order] of Object.entries(orders)) {
    const inputs = e.inputs.map((x) => {
      if (x.kind !== 'inscription') return x;
      const env = parseEnvelope(x.bytes); const f = fieldsOf(env);
      return input(x.kind, x.source, envelope({ ...f, metadata: encode(f.metadata, order) }));
    });
    t.ok(inputs.some((x, i) => x.digest !== e.inputs[i].digest), `${what}: nothing was re-encoded`);
    const r = await t.report({ ...e, inputs }); t.ok(sameResult(r, first), `${what}: another result (${jcs(r.axes)})`);
  }
});
function fieldsOf(env) { return { contentType: env.contentType ?? undefined, metaprotocol: 'og', metadata: env.metadata, body: env.body ?? undefined }; }
