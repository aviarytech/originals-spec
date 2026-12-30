// Part 3: the log. Where the rule allows it, a broken log here is hashed and signed as if it were good, so that only the rule named can refuse it.
import { rule } from '../lib/harness.mjs';
import { base58, clone, concat, fingerprint, finish, jcs, logBytes, METHOD, mh, Original, prove, utf8, Website } from '../lib/make.mjs';
import { accepted, edited, expect, plain, refused } from './_kit.mjs';

// ---------- 3.1 ----------
rule('3.1', 'two entries, one to a line', async (t) => { const o = plain(); o.rename('Harbor'); const r = await expect(t, o, 'verified'); t.is(r, 'version', o.last.versionId); });
rule('3.1', 'the last line has no line feed', async (t) => { const o = plain(); await expect(t, o, 'invalid', { log: logBytes(o.entries).slice(0, -1) }); });
rule('3.1', 'an empty line between two entries', async (t) => { const o = plain(); o.rename('Harbor'); await expect(t, o, 'invalid', { log: utf8(`${jcs(o.entries[0])}\n\n${jcs(o.last)}\n`) }); });
rule('3.1', 'an entry spread over two lines', async (t) => { const o = plain(); await expect(t, o, 'invalid', { log: utf8(jcs(o.last).replace(',"proof"', ',\n"proof"') + '\n') }); });
rule('3.1', 'a line that is not UTF-8', async (t) => {
  const o = plain({ state: { metadata: { note: '\ufffd' } } }), b = Buffer.from(logBytes(o.entries)), i = b.indexOf(Buffer.from('\ufffd'));
  await expect(t, o, 'verified'); await expect(t, o, 'invalid', { log: concat(b.subarray(0, i), Uint8Array.of(0xff), b.subarray(i + 3)) });
});
rule('3.1', 'a line that is a list, not an object', async (t) => { const o = plain(); await expect(t, o, 'invalid', { log: utf8(`[${jcs(o.last)}]\n`) }); });

// ---------- 3.2 ----------
const metadata = (value) => plain({ state: { metadata: { x: value } } });
const nested = (levels) => { let v = {}; for (let i = 1; i < levels; i++) v = { a: v }; return v; };
accepted('3.2', [
  ['the largest and the smallest whole number', () => metadata([9007199254740991, -9007199254740991, 0])],
  ['spaces between members and members in another order', () => { const o = metadata('y'), e = o.last; return { o, log: utf8(JSON.stringify({ state: e.state, proof: e.proof, parameters: e.parameters, versionTime: e.versionTime, versionId: e.versionId }).replace('{"state"', '{ "state"') + '\n') }; }],
  ['a character written as an escape', () => edited(metadata('Harbor!'), 'Harbor!', '\\u0048arbor!')],
  ['nested to 64 levels, the entry being the first', () => plain({ state: { metadata: nested(62) } })],
]);
refused('3.2', [
  ['a number written with a decimal point', () => edited(metadata(7), '"x":7', '"x":7.0')],
  ['a number written with an exponent', () => edited(metadata(700), '"x":700', '"x":7e2')],
  ['a fraction', () => metadata(0.5)],
  ['-0', () => edited(metadata(0), '"x":0', '"x":-0')],
  ['one more than the largest number', () => metadata(9007199254740992)],
  ['one less than the smallest number', () => metadata(-9007199254740992)],
  ['a number too large that programs round to another', () => edited(metadata(9007199254740992), '9007199254740992', '9007199254740993')],
  ['a member name twice in the state', () => edited(plain(), '"name":', '"name":"Another title","name":')],
  ['a member name twice in the entry', () => edited(plain(), '"parameters":', '"parameters":{},"parameters":')],
  ['a member name twice deep in the metadata', () => edited(metadata([{ y: 1 }]), '{"y":1}', '{"y":2,"y":1}')],
  ['one name twice, written in two ways', () => edited(metadata([{ y: 1 }]), '{"y":1}', '{"\\u0079":2,"y":1}')],
  ['a high surrogate alone', () => edited(metadata('\ufffd'), '\ufffd', '\\ud800')],
  ['a low surrogate alone', () => edited(metadata('\ufffd'), '\ufffd', '\\udc00')],
  ['a surrogate alone in a member name', () => edited(plain({ state: { metadata: { '\ufffd': 1 } } }), '\ufffd', '\\ud800')],
  ['nested to 65 levels below the entry', () => plain({ state: { metadata: nested(64) } })],
  ['nested to 65 levels below the entry, with lists', () => plain({ state: { metadata: { x: JSON.parse('['.repeat(63) + ']'.repeat(63)) } } })],
  ['NaN, which some programs read', () => edited(metadata('y'), '"y"', 'NaN')],
  ['text after the object on its line', () => { const o = plain(); return { o, log: utf8(`${jcs(o.last)} {}\n`) }; }],
]);

// ---------- 3.3: exactly these members ----------
const body = (edit) => plain({ body: edit }), state = (edit) => body((e) => { edit(e.state); }), later = (options, change) => { const o = plain(); o.add(change, options); return o; };
accepted('3.3', [
  ['metadata and a web address', () => plain({ state: { metadata: { by: 'hand', deep: [null, true, { a: 1 }] }, web: 'did:webvh:QmfT4uqcLMDWouRURrrZRH8Hs6nb48L4ffvqxuGKAnHrhv:site.example' } })],
  ['empty metadata', () => plain({ state: { metadata: {} } })],
  ['a name of 1,024 UTF-16 units', () => plain({ state: { name: 'n'.repeat(1024) } })],
  ['a name of 512 characters that take two units each', () => plain({ state: { name: '🌊'.repeat(512) } })],
  ['three decimals in a time', () => { const o = plain({ time: '2026-02-01T00:00:00.5Z' }); o.rename('b', { time: '2026-02-01T00:00:00.501Z' }); return o; }],
  ['a time that is later only in its decimals', () => { const o = plain({ time: '2026-02-01T00:00:00Z' }); o.rename('b', { time: '2026-02-01T00:00:00.001Z' }); return o; }],
  ['29 February in a leap year', () => plain({ time: '2024-02-29T23:59:59Z' })],
  ['an empty file', () => plain({ file: new Uint8Array() })],
]);
refused('3.3', [
  ['an extra member in the entry', () => body((e) => { e.note = 'x'; })],
  ['an extra member in the parameters', () => body((e) => { e.parameters.updateKeys = []; })],
  ['an extra member in the state', () => state((s) => { s.editor = 'x'; })],
  ['an extra member in the author', () => state((s) => { s.author.name = 'x'; })],
  ['an extra member in the resource', () => state((s) => { s.resource.url = 'x'; })],
  ['an extra member beside the finished entry', () => plain({ after: (e) => { e.note = 'x'; } })],
  ['no versionTime', () => body((e) => { delete e.versionTime; })],
  ['no name', () => state((s) => { delete s.name; })],
  ['no resource', () => state((s) => { delete s.resource; })],
  ['no media type', () => state((s) => { delete s.resource.mediaType; })],
  ['no size', () => state((s) => { delete s.resource.size; })],
  ['no parameters in a later entry', () => later({ body: (e) => { delete e.parameters; } })],
  ['no proof', () => plain({ after: (e) => { delete e.proof; } })],
  ['the method in a later entry', () => later({ body: (e) => { e.parameters = { method: METHOD }; } })],
  ['"deactivated": false', () => later({ body: (e) => { e.parameters = { deactivated: false }; } })],
  ['"deactivated": 1', () => later({ body: (e) => { e.parameters = { deactivated: 1 }; } })],
  ['a first entry that ends the Original', () => body((e) => { e.parameters.deactivated = true; })],
  ['parameters that are a list', () => later({ body: (e) => { e.parameters = []; } })],
  ['an author did that is a number', () => state((s) => { s.author.did = 7; })],
  ['an identity version that is a number', () => state((s) => { s.author.versionId = 1; })],
  ['a media type that is a list', () => state((s) => { s.resource.mediaType = ['text/plain']; })],
  ['a digest that is a list', () => state((s) => { s.resource.digest = [s.resource.digest]; })],
  ['a web address that is a number', () => state((s) => { s.web = 7; })],
  ['a name that is a number', () => state((s) => { s.name = 7; })],
  ['an empty name', () => state((s) => { s.name = ''; })],
  ['a name of 1,025 characters', () => state((s) => { s.name = 'n'.repeat(1025); })],
  ['a name of 513 characters that take two units each', () => state((s) => { s.name = '🌊'.repeat(513); })],
  ['metadata that is a list', () => state((s) => { s.metadata = [1]; })],
  ['metadata that is text', () => state((s) => { s.metadata = 'x'; })],
  ['metadata that is null', () => state((s) => { s.metadata = null; })],
  ['a size that is text', () => state((s) => { s.resource.size = '14'; })],
  ['a negative size', () => state((s) => { s.resource.size = -1; })],
  ['a media type in capitals', () => state((s) => { s.resource.mediaType = 'Text/Plain'; })],
  ['a media type with a parameter', () => state((s) => { s.resource.mediaType = 'text/plain;charset=utf-8'; })],
  ['a media type without a slash', () => state((s) => { s.resource.mediaType = 'text'; })],
  ['an id that is not the scid', () => later({}, (s) => { s.id = `did:og:${mh(utf8('another'))}`; })],
  ['a web address that is not did:webvh', () => state((s) => { s.web = 'https://site.example'; })],
  ['a list of web addresses', () => state((s) => { s.web = ['did:webvh:QmfT4uqcLMDWouRURrrZRH8Hs6nb48L4ffvqxuGKAnHrhv:site.example']; })],
  ['a sat that is a bare number', () => state((s) => { s.btc = 1234567890; })],
  ...['did:key:z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK', 'did:web:site.example'].map((did) => [`an author that is ${did}`, () => {
    const a = new Website(); return new Original(a, { body: (e) => { e.state.author.did = did; }, proofs: (e) => [prove(a.ed, e, `${did}#key-1`), prove(a.pq, e, `${did}#pq-1`)] }); // the proofs name the same author
  }]),
  ['a time with four decimals', () => plain({ time: '2026-02-01T00:00:00.0001Z' })],
  ['a time that is not in UTC', () => plain({ time: '2026-02-01T00:00:00+01:00' })],
  ['30 February', () => plain({ time: '2026-02-30T00:00:00Z' })],
  ['29 February in a common year', () => plain({ time: '2026-02-29T00:00:00Z' })],
  ['hour 25', () => plain({ time: '2026-02-01T25:00:00Z' })],
  ['second 60', () => plain({ time: '2026-06-30T23:59:60Z' })],
  ['the same time as the entry before', () => { const o = plain({ time: '2026-02-01T00:00:00Z' }); o.rename('b', { time: '2026-02-01T00:00:00Z' }); return o; }],
  ['the same time as the entry before, written with a decimal', () => { const o = plain({ time: '2026-02-01T00:00:00.5Z' }); o.rename('b', { time: '2026-02-01T00:00:00.500Z' }); return o; }],
  ['an earlier time than the entry before', () => { const o = plain({ time: '2026-02-01T00:00:01Z' }); o.rename('b', { time: '2026-02-01T00:00:00.999Z' }); return o; }],
]);

rule('3.3', 'a did:webvh author without a scid', async (t) => {
  const a = new Website(), did = 'did:webvh:site.example'; await expect(t, new Original(a, { body: (e) => { e.state.author.did = did; }, proofs: (e) => [prove(a.ed, e, `${did}#key-1`), prove(a.pq, e, `${did}#pq-1`)] }), ['incomplete', 'invalid']); // the rules leave open which of the two
});
rule('3.3', 'an empty identity version', async (t) => { await expect(t, state((s) => { s.author.versionId = ''; }), ['incomplete', 'invalid']); }); // the rules leave open which of the two

// ---------- 3.4 ----------
const wrongHash = (head, bytes = 32) => 'z' + base58.encode(concat(Uint8Array.from(head), Buffer.from('ab'.repeat(bytes), 'hex')));
refused('3.4', [
  ['a digest without the z', () => state((s) => { s.resource.digest = s.resource.digest.slice(1); })],
  ['a digest with another letter for the z', () => state((s) => { s.resource.digest = `u${s.resource.digest.slice(1)}`; })],
  ['a digest in hexadecimal', () => state((s) => { s.resource.digest = 'ab'.repeat(32); })],
  ['a digest of another hash function', () => state((s) => { s.resource.digest = wrongHash([0x13, 0x20]); })],
  ['a digest with a wrong length in front', () => state((s) => { s.resource.digest = wrongHash([0x12, 0x40]); })],
  ['a digest that is a byte short', () => state((s) => { s.resource.digest = wrongHash([0x12, 0x20], 31); })],
  ['a digest with a byte more', () => state((s) => { s.resource.digest = wrongHash([0x12, 0x20], 33); })],
  ['a digest with a letter base58btc leaves out', () => state((s) => { s.resource.digest = `${s.resource.digest.slice(0, -1)}0`; })],
]);
accepted('3.4', [
  ['member names that sort differently as UTF-16 and as code points', () => plain({ state: { metadata: { '\u{1F30A}': 1, '\uff5e': 2, é: 3, z: 4, '10': 5, '9': 6 } } })],
  ['characters that JCS escapes and characters it does not', () => plain({ state: { metadata: { x: '\u0000\b\t\n\f\r\u001f"\\/\u007f\u2028<é🌊' } } })],
]);

// ---------- 3.5 ----------
accepted('3.5', [
  ['the scid also appears in the metadata, in a name and in a value', () => plain({ state: { metadata: { 'about {SCID}': 'did:og:{SCID}' } } })],
  ['the scid also appears inside a list', () => plain({ state: { metadata: { see: ['did:og:{SCID}', [{ x: '{SCID}, twice: {SCID}' }]] } } })],
]);
rule('3.5', 'a scid that is the fingerprint of something else', async (t) => {
  const o = plain(), a = o.author, scid = mh(utf8('something else'));
  const draft = JSON.parse(JSON.stringify(o.last).replaceAll(o.scid, scid)); delete draft.proof;
  await expect(t, o, 'invalid', { log: [finish(draft, scid, 1, a.sign)] });
});
rule('3.5', 'a changed first entry whose versionId was made again', async (t) => { const o = plain(), d = clone(o.last); delete d.proof; d.state.name = 'Another'; await expect(t, o, 'invalid', { log: [finish(d, o.scid, 1, o.author.sign)] }); });
rule('3.5', 'a placeholder left in the first entry', async (t) => {
  const o = plain({ state: { metadata: { note: '{SCID}' } } }), d = clone(o.last); delete d.proof;
  d.state.metadata.note = '{SCID}'; // the fingerprint in 3.5 is the same either way, so only the last sentence of 3.5 refuses this
  await expect(t, o, 'verified'); await expect(t, o, 'invalid', { log: [finish(d, o.scid, 1, o.author.sign)] });
});
refused('3.5', [
  ['a placeholder left in a later entry', () => later({}, (s) => { s.metadata = { note: 'see did:og:{SCID}' }; })],
  ['a placeholder left in a member name', () => later({}, (s) => { s.metadata = { '{SCID}': 1 }; })],
]);

// ---------- 3.6 ----------
rule('3.6', 'an old entry changed after the next one was made', async (t) => { const o = plain(); o.rename('b'); o.rename('c'); const log = clone(o.entries); log[1].state.name = 'changed'; await expect(t, o, 'invalid', { log }); });
rule('3.6', 'an entry with a wrong fingerprint, and signatures made over it', async (t) => {
  for (const [what, n, before] of [['made for another entry before', 2, () => `1-${fingerprint({ a: 1 })}`], ['made with the scid, as in a first entry', 2, (o) => o.scid], ['made with the entry’s own number', 2, () => '2'], ['in the first entry', 1, () => `1-${fingerprint({ a: 1 })}`]]) {
    const o = plain(); if (n === 2) o.rename('b'); const log = [...o.entries], d = clone(log[n - 1]); delete d.proof; log[n - 1] = finish(d, before(o), n, o.author.sign); await expect(t, o, 'invalid', { log }, what);
  }
});
rule('3.6', 'an entry taken out of the middle', async (t) => { const o = plain(); o.rename('b'); o.rename('c'); await expect(t, o, 'invalid', { log: [o.entries[0], o.entries[2]] }); });
rule('3.6', 'the first entry taken out', async (t) => { const o = plain(); o.rename('b'); await expect(t, o, 'invalid', { log: [o.last] }); });
rule('3.6', 'two entries swapped', async (t) => { const o = plain(); o.rename('b'); o.rename('c'); await expect(t, o, 'invalid', { log: [o.entries[0], o.entries[2], o.entries[1]] }); });
rule('3.6', 'the same entry twice', async (t) => { const o = plain(); o.rename('b'); await expect(t, o, 'invalid', { log: [...o.entries, o.last] }); });
rule('3.6', 'an entry that skips a number', async (t) => { const o = plain(), e = o.rename('b', { push: false }), d = { ...e }; delete d.proof; await expect(t, o, 'invalid', { log: [...o.entries, finish(d, o.last.versionId, 3, o.author.sign)] }); });
rule('3.6', 'an entry number with a zero in front', async (t) => { const o = plain(), e = o.rename('b', { push: false }), d = { ...e }; delete d.proof; await expect(t, o, 'invalid', { log: [...o.entries, finish(d, o.last.versionId, '02', o.author.sign)] }); });
rule('3.6', 'an entry that carries on from another Original', async (t) => { const o = plain(), p = new Original(o.author); p.rename('b'); await expect(t, o, 'invalid', { log: [o.entries[0], p.last] }); });
rule('3.6', 'an entry whose fingerprint is that of another entry', async (t) => { const o = plain(); o.rename('b'); const log = clone(o.entries); log[1].versionId = `2-${fingerprint({ a: 1 })}`; await expect(t, o, 'invalid', { log }); });

// ---------- 3.7 ----------
rule('3.7', 'the DID document of a version', async (t) => {
  const web = 'did:webvh:QmfT4uqcLMDWouRURrrZRH8Hs6nb48L4ffvqxuGKAnHrhv:site.example', o = plain();
  const parts = (d) => ({ id: d.id, controller: d.controller, aka: d.alsoKnownAs ?? [], service: d.service });
  const service = () => [{ id: '#files', type: 'OriginalsFiles', serviceEndpoint: o.last.state.resource }];
  t.equal(parts(await t.adapter.document(o.last)), { id: o.id, controller: o.author.did, aka: [], service: service() }, 'the first version');
  o.file(utf8('Harbor at noon')); o.add((s) => { s.web = web; s.btc = 'did:btco:1234567890'; });
  const d = parts(await t.adapter.document(o.last)); d.aka.sort();
  t.equal(d, { id: o.id, controller: o.author.did, aka: ['did:btco:1234567890', web], service: service() }, 'a version with a web address and a sat');
}, { needs: ['document'] });
