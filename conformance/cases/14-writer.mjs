// Section 14, writers: the exact bundle bytes, and the fields of an inscription.
import { row, World, webvh, start, anchored, clone, jcs, utf8, digest, descriptor, evidence, zipHeaders, publication, envelopeFields, Chain, freshSat } from './_kit.mjs';
import { sameResult } from '../lib/harness.mjs';
import { jsonOf, bytesOf } from '../lib/vectors.mjs';
import { carry } from '../lib/carriers.mjs';
import { decodeCbor } from '../../vectors/tools/verify-lib.mjs';

const b = (id, title, run) => row(id, title, run, { needs: ['writeBundle'] });
const p = (id, title, run) => row(id, title, run, { needs: ['writePublication'] });
const write = (t, w, { signers = [w.author], resources = [...w.resources.values()], log = utf8(w.entries.map((e) => `${jcs(e)}\n`).join('')), missing = [] } = {}) =>
  t.adapter.writeBundle({ original: w.did, log, entries: w.entries, checkpoint: w.head.versionId, signers: signers.map((s) => ({ did: s.did, log: utf8(s.log()) })), resources: Object.fromEntries(resources.map((x) => [digest(x), x])), missing });
const names = (z) => z.entries.map((e) => e.name);
const manifestOf = (z) => JSON.parse(Buffer.from(z.entries.find((e) => e.name === 'originals-bundle.json')?.data ?? utf8('null')).toString('utf8'));

b('T14-006', 'an anchored Original whose entries name previews', async (t) => {
  const preview = utf8('a small preview'); const a = anchored({ body: 'preview', preview: descriptor(preview, 'image/webp'), publish: { body: preview, contentType: 'image/webp' } });
  const z = zipHeaders(await write(t, a.world)); const m = manifestOf(z);
  t.ok(!names(z).includes(`resources/${digest(preview)}`), 'the preview is under resources/');
  t.equal([m?.completeness, m?.missing], ['complete', []], 'completeness and missing');
  t.ok(names(z).includes(`resources/${a.world.head.state.asset.resource.digest}`), 'the resource version is not there');
});
b('T14-018', 'the same contents twice', async (t) => {
  const { world: w } = start(); const all = [...w.resources.values()];
  const x = await write(t, w), y = await write(t, w, { resources: [...all].reverse() });
  t.ok(Buffer.compare(Buffer.from(x), Buffer.from(y)) === 0, 'the two archives differ');
});
b('T14-024', 'the order, dates and flags a writer gives', async (t) => {
  const { world: w } = start(); const z = zipHeaders(await write(t, w));
  t.ok(!z.comment && z.contiguous, 'an archive comment, or bytes between the parts');
  const sorted = [...z.entries].sort((x, y) => Buffer.compare(x.nameBytes, y.nameBytes)).map((e) => e.name); t.equal(names(z), sorted, 'the order of names');
  for (const e of z.entries) {
    t.equal([e.made, e.need, e.flags, e.method, e.time, e.date, e.extra, e.comment, e.disk, e.internal, e.external], [0x0314, 10, 0x0800, 0, 0, 0x0021, 0, 0, 0, 0, 0x81a40000], `the central header of ${e.name}`);
    t.equal(e.local, { need: 10, flags: 0x0800, method: 0, time: 0, date: 0x0021, extra: 0 }, `the local header of ${e.name}`);
  }
});
b('T14-076', 'the vector bundle, byte for byte', async (t) => {
  const log = bytesOf('local/asset/did.jsonl'), author = bytesOf('local/author/did.jsonl'); const index = jsonOf('index.json');
  const entries = Buffer.from(log).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
  const resources = Object.fromEntries(['v1.md', 'v2.md'].map((f) => bytesOf(`local/resources/${f}`)).map((x) => [digest(x), x]));
  const got = await t.adapter.writeBundle({ original: index.original, log, entries, checkpoint: entries.at(-1).versionId, signers: [{ did: index.author, log: author }], resources, missing: [] });
  const want = bytesOf('local/bundle/bundle.zip');
  t.equal(names(zipHeaders(got)), names(zipHeaders(want)), 'the names in the bundle');
  t.ok(Buffer.compare(Buffer.from(got), Buffer.from(want)) === 0, 'the bundle’s bytes differ from the vector’s');
});
/** What an envelope says, field by field in the order written. */
const read = (bytes) => { const e = envelopeFields(bytes); return { tags: e.fields.map((f) => f.tag).filter((x, i, all) => x !== all[i - 1]), metadata: decodeCbor(new Uint8Array(Buffer.concat(e.fields.filter((f) => f.tag === 5).map((f) => f.value)))), body: e.body }; };
p('T14-076', 'the vector’s entries inscribed', async (t) => {
  const parts = [1, 2].map((n) => read(bytesOf(`bitcoin/inscriptions/part-${n}.envelope.bin`))); const entries = parts.flatMap((x) => x.metadata.entries);
  const got = (await t.adapter.writePublication({ entries, body: parts.at(-1).body })).map(read);
  t.equal(got.flatMap((x) => x.metadata.entries), entries, 'the entries'); t.equal(got.at(-1).tags, parts.at(-1).tags, 'the fields of the final part, in order');
  t.ok(Buffer.compare(Buffer.from(got.at(-1).body ?? []), Buffer.from(parts.at(-1).body)) === 0, 'the body');
  for (const x of got.slice(0, -1)) t.equal(x.tags, parts[0].tags, 'the fields of an earlier part, in order');
});
p('T14-078', 'the order of an envelope’s fields', async (t) => {
  const w = new World(webvh()); w.anchorEntry(freshSat(), { body: 'full' });
  const [e] = (await t.adapter.writePublication({ entries: w.entries, body: utf8('version 1') })).map(read);
  t.equal(e.tags, [1, 7, 5], 'content type, metaprotocol, metadata');
  const none = new World(webvh()); none.anchorEntry(freshSat()); const [n] = (await t.adapter.writePublication({ entries: none.entries, body: null })).map(read);
  t.equal(n.tags, [7, 5], 'with no body'); t.ok(!n.body, 'a body is written');
});
/** One publication, with the map members of its metadata in the implementation’s order and in reverse. */
row('T14-098', 'the same publication with its map members in two orders', async (t) => {
  const chain = new Chain(), w = new World(webvh()), sat = freshSat(); w.anchorEntry(sat);
  const own = await t.adapter.writePublication({ entries: w.entries, body: null }); const other = publication(w, w.entries, { keyOrder: (k) => [...k].reverse() });
  t.equal(own.map((x) => read(x).metadata), other.map((x) => read(x).metadata), 'the decoded metadata');
  const ids = chain.inscribe(sat, own); const tip = chain.tip(); const x = await t.report(chain.evidence(w, { tip }));
  t.axes(x, { bitcoin: 'anchored', outcome: 'verified' }); chain.sats.get(sat).forEach((i, n) => { i.envelope = other[n]; });
  t.ok(sameResult(x, await t.report(chain.evidence(w, { tip }))), 'the report depends on the order'); t.equal(ids.length, other.length, 'parts');
}, { needs: ['verify', 'writePublication'] });
p('T14-104', 'the metadata object’s members', async (t) => {
  const w = new World(webvh()); w.anchorEntry(freshSat()); for (const x of await t.adapter.writePublication({ entries: w.entries, body: null })) t.equal(Object.keys(read(x).metadata), ['entries'], 'one part');
  const big = new World(webvh()); for (let i = 0; i < 7; i++) big.entry((s) => { s.asset.metadata = { note: String(i).repeat(60_000) }; }); big.anchorEntry(freshSat());
  const parts = (await t.adapter.writePublication({ entries: big.entries, body: null })).map(read); t.ok(parts.length > 1, 'about 420,000 bytes in one inscription');
  parts.forEach((x, i) => { t.equal(Object.keys(x.metadata).sort(), ['entries', 'part'], `part ${i + 1}`); t.equal(x.metadata.part, [i + 1, parts.length], 'part'); });
  t.equal(parts.flatMap((x) => x.metadata.entries.map((e) => e.versionId)), big.entries.map((e) => e.versionId), 'the entries, in order');
});
p('T7-037', 'a carried file given as the body', async (t) => {
  const version = utf8('# Field notes\n'); const w = new World(webvh(), { bytes: version, mediaType: 'text/markdown' }); const file = carry(version, w.entries, 'text/markdown'); w.anchorEntry(freshSat(), { body: 'full' });
  let parts; try { parts = await t.adapter.writePublication({ entries: w.entries, body: file }); } catch { return t.ok(true, 'refused'); }
  t.ok(Buffer.compare(Buffer.from(read(parts.at(-1)).body ?? []), Buffer.from(version)) === 0, 'the carrier is inscribed');
});
row('T7-061', 'an entry written again another way', async (t) => {
  const { world: w } = start(); const signed = w.entries.map((e) => `${jcs(e)}\n`).join(''); const changed = clone(w.entries); changed[1].state.asset.name = `${changed[1].state.asset.name} `; changed[1].proof[0].cryptosuite = 'eddsa-rdfc-2022';
  let zip; try { zip = await write(t, w, { log: utf8(changed.map((e) => `${jcs(e)}\n`).join('')) }); } catch { return t.ok(true, 'refused'); }
  const log = zipHeaders(zip).entries.find((e) => e.name === 'asset/did.jsonl')?.data; if (Buffer.from(log ?? []).toString('utf8') === signed) return;
  const r = await t.report(evidence(w, { logs: [new Uint8Array(log)] })); t.ok(t.label(r, w.head)?.status !== 'accepted', 'the altered entry is reported as signed');
}, { needs: ['verify', 'writeBundle'] });
