// Reading a carried file (P7.12 to P7.14, P14.14 to P14.17).
import { row, World, webvh, utf8, concat, jcs, anchored, freshKey, proof } from './_kit.mjs';
import { piece, read, passes, none, badLog, failed, history } from './_carried.mjs';
import { carry, trailer, textBlock, jsonMember, sample, TEXT, TRAILER, JSON_MEMBER, XML, FOOTER, END } from '../lib/carriers.mjs';
import { sized } from './_sized.mjs';

const reads = { needs: 'readCarried' };
const r_ = (id, title, run) => row(id, title, run, reads);

r_('T14-029', 'Which carrier each media type has', async (t) => {
  for (const m of ['image/PNG', ...TRAILER, ...Object.keys(TEXT), ...JSON_MEMBER]) { const p = piece(m); passes(t, m, await read(t, p, carry(p.version, p.entries, m)), p); }
  const wrong = [
    ['application/javascript', sample('text/javascript'), (p) => textBlock(p.version, p.entries, { prefix: '// ' })],
    ['application/pdf', utf8('%PDF-1.4\n%%EOF\n'), (p) => trailer(p.version, p.entries)],
    ['application/vc+json', utf8('{"type":"VerifiableCredential"}'), (p) => jsonMember(p.version, p.entries)],
  ];
  for (const [m, bytes, build] of wrong) { const p = piece(m, bytes); failed(t, `${m} with another type's carrier`, await read(t, p, build(p))); }
});

// ---------- Trailer ----------
const png = () => piece('image/png');
r_('T14-030', 'A trailer whose length or footer is damaged', async (t) => {
  const p = png();
  passes(t, 'the undamaged trailer', await read(t, p, trailer(p.version, p.entries)), p);
  const size = trailer(p.version, p.entries).length;
  none(t, 'a length over the file size less 24', await read(t, p, trailer(p.version, p.entries, { length: size - 23 })));
  none(t, 'a length near 2^64', await read(t, p, trailer(p.version, p.entries, { length: 2n ** 64n - 8n })));
  const unix = Uint8Array.from([...FOOTER].filter((b, i) => !(b === 0x0d && FOOTER[i + 1] === 0x0a)));
  none(t, 'a footer with CR LF turned into LF', await read(t, p, trailer(p.version, p.entries, { footer: unix })));
  const dos = Uint8Array.from([...FOOTER].flatMap((b, i) => (b === 0x0a && FOOTER[i - 1] !== 0x0d ? [0x0d, 0x0a] : [b])));
  none(t, 'a footer with LF turned into CR LF', await read(t, p, trailer(p.version, p.entries, { footer: dos })));
});
r_('T14-031', 'A trailer at 16 MiB and one byte over', async (t) => {
  const p = png(); const fill = (n) => { const b = new Uint8Array(n).fill(0x20); b[n - 1] = 0x0a; return b; };
  badLog(t, 'a length of 16,777,192', await read(t, p, trailer(p.version, [], { log: fill(16_777_192) })), 'trailer');
  none(t, 'a length of 16,777,193', await read(t, p, trailer(p.version, [], { log: fill(16_777_193) })));
});
r_('T14-032', 'A file of 16 to 23 bytes ending in the footer magic', async (t) => {
  const p = png();
  for (let n = 0; n <= 7; n++) none(t, `${16 + n} bytes`, await read(t, p, concat(new Uint8Array(n), FOOTER)));
});
r_('T14-033', 'An entry line of 70,000 bytes whose JCS form is 60,000', async (t) => {
  const author = webvh(); const world = new World(author); const version = sample('image/png');
  const e = sized(world, 60_000, { change: (s, pad) => { world.version(s, version, 'image/png'); s.asset.metadata = { pad }; } });
  let line = jcs(e); let left = 70_000 - line.length;
  line = line.replace(/a{6000,}/, (run) => { const k = Math.floor(left / 5); left -= k * 5; return '\\u0061'.repeat(k) + run.slice(k); });
  const log = utf8(jcs(world.entries[0]) + '\n' + line + '\n');
  const p = { author, world, version, entries: world.entries };
  passes(t, `a line of ${line.length} bytes`, await read(t, p, trailer(version, p.entries, { log })), p);
});
r_('T14-034', 'A trailer whose log breaks the line format', async (t) => {
  const p = png(); const text = p.entries.map((e) => jcs(e) + '\n').join('');
  for (const [what, bad] of [['no final line feed', text.slice(0, -1)], ['a blank line', text.replace('\n', '\n\n')], ['CR LF line ends', text.replaceAll('\n', '\r\n')], ['a byte order mark', '\ufeff' + text], ['no bytes at all', '']])
    badLog(t, what, await read(t, p, trailer(p.version, p.entries, { log: utf8(bad) })), 'trailer');
});

// ---------- Text block ----------
const md = () => piece('text/markdown'), txt = () => piece('text/plain'), css = () => piece('text/css'), py = () => piece('text/x-python');
r_('T14-035', 'A last line with no line end', async (t) => {
  for (const p of [md(), txt(), py()]) passes(t, p.mediaType, await read(t, p, textBlock(p.version, p.entries, TEXT[p.mediaType], { last: '' })), p);
});
r_('T14-036', 'A bad line, or no entry line, between the markers', async (t) => {
  const p = py(), m = md();
  const insert = (line) => ({ prefixed: (x) => [...x.slice(0, 2), line, ...x.slice(2)] });
  badLog(t, 'a blank line', await read(t, p, textBlock(p.version, p.entries, TEXT[p.mediaType], insert(''))), 'text');
  badLog(t, 'an unprefixed line', await read(t, p, textBlock(p.version, p.entries, TEXT[p.mediaType], insert('{}'))), 'text');
  badLog(t, 'a line that is not JSON', await read(t, p, textBlock(p.version, p.entries, TEXT[p.mediaType], insert('# hello'))), 'text');
  badLog(t, 'a line that is not JSON in a block comment', await read(t, m, textBlock(m.version, m.entries, XML, insert('hello'))), 'text');
  badLog(t, 'no entry line', await read(t, p, textBlock(p.version, [], TEXT[p.mediaType])), 'text');
});
r_('T14-037', 'A block at the very start of the file', async (t) => {
  const p = piece('text/plain', new Uint8Array(0));
  passes(t, 'an empty version with its line feed', await read(t, p, textBlock(p.version, p.entries, {})), p);
  none(t, 'the same with no line feed before it', await read(t, p, textBlock(p.version, p.entries, {}, { before: '' })));
});
r_('T14-039', 'An earlier block is content', async (t) => {
  const p = txt(); const once = textBlock(p.version, p.entries, {});
  none(t, 'a block followed by content', await read(t, p, concat(once, utf8('More of the text.\n'))));
  const q = piece('text/plain', concat(once, utf8('More of the text.\n')));
  passes(t, 'a version that holds an earlier block', await read(t, q, textBlock(q.version, q.entries, {})), q);
});
r_('T14-040', 'CR LF line ends, then blank lines and spaces', async (t) => {
  for (const m of ['text/plain', 'text/html', 'text/x-python']) {
    const p = piece(m, Buffer.from(sample(m)).toString().replaceAll('\n', '\r\n'));
    passes(t, m, await read(t, p, textBlock(p.version, p.entries, TEXT[m], { eol: '\r\n', after: '\r\n  \t\r\n\n ' })), p);
  }
});
r_('T14-041', 'A separator of CR LF instead of one LF', async (t) => {
  const p = piece('text/plain', 'Harbor\r\nat dawn.\r\n');
  const r = await read(t, p, textBlock(p.version, p.entries, {}, { eol: '\r\n', before: '\r\n' }));
  failed(t, 'the file', r); t.equal(r.bytes, 'mismatch', 'the remaining bytes');
});
r_('T14-042', 'Escaped entry lines, and lines with raw characters that could end the comment', async (t) => {
  const p = piece('text/html', undefined, { name: 'Café --> dawn' });
  passes(t, 'escaped as \\u', await read(t, p, textBlock(p.version, p.entries, XML)), p);
  const raw = (edit) => ({ lines: (x) => x.map(edit) });
  none(t, 'a raw character outside ASCII', await read(t, p, textBlock(p.version, p.entries, XML, raw((l) => l.replaceAll('\\u00e9', 'é')))));
  none(t, 'a raw closer', await read(t, p, textBlock(p.version, p.entries, XML, raw((l) => l.replaceAll('-\\u002d>', '-->')))));
  const q = piece('text/html', undefined, { name: 'Harbor -- dawn' });
  passes(t, 'an escaped --', await read(t, q, textBlock(q.version, q.entries, XML)), q);
  none(t, 'a raw --', await read(t, q, textBlock(q.version, q.entries, XML, raw((l) => l.replaceAll('-\\u002d', '--')))));
  const c = piece('text/css', undefined, { name: 'Harbor */ dawn' });
  passes(t, 'an escaped */', await read(t, c, textBlock(c.version, c.entries, TEXT['text/css'])), c);
  none(t, 'a raw */', await read(t, c, textBlock(c.version, c.entries, TEXT['text/css'], raw((l) => l.replaceAll('*\\u002f', '*/')))));
});
r_('T14-055', 'A closer or opener not beside its marker', async (t) => {
  const p = css(); const s = TEXT['text/css'];
  passes(t, 'the block itself', await read(t, p, textBlock(p.version, p.entries, s)), p);
  none(t, 'a line between END and the closer', await read(t, p, textBlock(p.version, p.entries, s, { lines: (x) => [...x.slice(0, -1), 'x', x.at(-1)] })));
  none(t, 'a line between the opener and BEGIN', await read(t, p, textBlock(p.version, p.entries, s, { lines: (x) => [x[0], 'x', ...x.slice(1)] })));
  none(t, 'no END marker', await read(t, p, textBlock(p.version, p.entries, s, { lines: (x) => x.filter((l) => l !== END) })));
  none(t, 'no opener', await read(t, p, textBlock(p.version, p.entries, s, { lines: (x) => x.slice(1) })));
});

// ---------- JSON member ----------
const doc = (text = '{\n  "harbor": "dawn",\n  "n": 1\n}\n') => piece('application/json', text);
r_('T14-044', 'Entries reformatted and their keys reordered', async (t) => {
  const p = doc();
  const reversed = (v) => (Array.isArray(v) ? v.map(reversed) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, reversed(v[k])])) : v);
  passes(t, 'the reformatted member', await read(t, p, jsonMember(p.version, p.entries, { value: JSON.stringify(reversed(p.entries), null, 4) })), p);
});
r_('T14-045', 'Two root members named originalLog', async (t) => {
  const p = doc(); const once = jsonMember(p.version, p.entries);
  for (const [what, name] of [['the same spelling', '"originalLog"'], ['one spelled with escapes', '"original\\u004cog"']]) {
    const r = await read(t, p, jsonMember(once, p.entries, { name }));
    failed(t, what, r); t.ok(!r.report?.entries?.some((e) => e.status === 'accepted'), `${what}: one of the two logs was read`);
  }
  passes(t, 'one member spelled with escapes', await read(t, p, jsonMember(p.version, p.entries, { name: '"original\\u004cog"' })), p);
});
r_('T14-046', 'A member of that name nested below the root', async (t) => {
  const p = doc();
  none(t, 'the nested member', await read(t, p, utf8(`{"inner":{"originalLog":${JSON.stringify(p.entries)}}}`)));
});
r_('T14-047', 'A 64-bit integer or a nested duplicate key outside the member', async (t) => {
  for (const text of ['{"id":9223372036854775807}', '{"a":{"x":1,"x":2}}', '{"n":1e400,"s":"\\ud800"}']) { const p = doc(text); passes(t, text, await read(t, p, jsonMember(p.version, p.entries)), p); }
});
r_('T14-048', 'A member whose value is not an array of entries', async (t) => {
  const p = doc();
  for (const value of ['5', '[1]', '[]', '{}', 'null']) badLog(t, `the value ${value}`, await read(t, p, jsonMember(p.version, p.entries, { value })), 'json');
});
r_('T14-049', 'A byte order mark, and a member that is the only one', async (t) => {
  const p = doc('\ufeff{}'); const file = utf8('\ufeff{"originalLog":' + JSON.stringify(p.entries) + '}');
  passes(t, 'after a byte order mark', await read(t, p, file), p);
  const q = doc('{}'); passes(t, 'the only member', await read(t, q, utf8('{"originalLog":' + JSON.stringify(q.entries) + '}')), q);
});
r_('T14-050', 'A document nested 1,024 and 1,025 levels', async (t) => {
  const nest = (levels) => '{"a":' + '['.repeat(levels - 1) + ']'.repeat(levels - 1) + '}';
  const p = doc(nest(1024)); passes(t, '1,024 levels', await read(t, p, jsonMember(p.version, p.entries)), p);
  const q = doc(nest(1025)); none(t, '1,025 levels', await read(t, q, jsonMember(q.version, q.entries)));
});

// ---------- Whatever the carrier ----------
r_('T14-053', 'A wrong or missing file name extension', async (t) => {
  for (const p of [png(), md(), doc()]) for (const hint of ['photo.png', 'notes.md', 'data.json', 'song.wav', 'file', undefined]) {
    passes(t, `${p.mediaType} hinted as ${hint}`, await read(t, p, carry(p.version, p.entries, p.mediaType), hint === undefined ? {} : { hint }), p);
  }
});
r_('T7-021', 'A carried file whose bytes and log both check', async (t) => {
  for (const p of [png(), md(), doc()]) {
    const r = await read(t, p, carry(p.version, p.entries, p.mediaType)); passes(t, p.mediaType, r, p);
    t.axes(r.report ?? {}, { bitcoin: 'not-read', identity: 'complete' });
  }
});
r_('T7-022', 'Remaining bytes that differ', async (t) => {
  const p = piece('text/plain', 'Harbor\nat dawn.\n'); const block = (v) => textBlock(utf8(v), p.entries, {});
  for (const [what, v] of [['one byte changed', 'Harbor\nat dawm.\n'], ['changed line endings', 'Harbor\r\nat dawn.\r\n'], ['one byte added', 'Harbor\nat dawn.\n\n']]) {
    const r = await read(t, p, block(v)); failed(t, what, r); t.equal(r.bytes, 'mismatch', `${what}: the remaining bytes`);
  }
});
/** Read with no resolver, counting any request the reader makes by itself. */
async function unasked(t, what, p, file) {
  const real = globalThis.fetch; let requests = 0;
  globalThis.fetch = async () => { requests++; throw new Error('no network in this suite'); };
  try {
    const r = await t.adapter.readCarried(file, {});
    t.equal(requests, 0, `${what}: requests made`);
    t.ok(r.overall !== 'verified', `${what}: the file passed with no signer history`);
    for (const e of p.entries) t.status(r.report ?? {}, e, 'unchecked');
    t.axes(r.report ?? {}, { identity: 'incomplete' }, what);
  } finally { globalThis.fetch = real; }
}
r_('T7-023', 'Opened with no opt-in to resolve', async (t) => { const p = md(); await unasked(t, 'the read', p, carry(p.version, p.entries, p.mediaType)); });
r_('T7-041', 'Imported, then read again with no opt-in', async (t) => {
  const p = md(); const file = carry(p.version, p.entries, p.mediaType);
  await unasked(t, 'the import', p, file); await unasked(t, 'the later read', p, file);
});
r_('T7-024', 'Read offline, the signer not resolvable', async (t) => {
  const p = md(); let asked = 0;
  const r = await t.adapter.readCarried(carry(p.version, p.entries, p.mediaType), { resolve: async () => { asked++; return null; } });
  t.ok(asked > 0, 'the resolver was never asked, though the caller opted in');
  t.ok(r.overall === 'incomplete' || r.overall === 'failed', `the file is ${r.overall}`);
  t.axes(r.report ?? {}, { identity: 'incomplete', outcome: 'incomplete' });
  for (const e of p.entries) t.status(r.report ?? {}, e, 'unchecked');
});
r_('T7-025', 'A forged log naming a real author, on matching bytes', async (t) => {
  const author = webvh(), forger = freshKey('forger');
  const world = new World(author, { bytes: sample('text/markdown'), mediaType: 'text/markdown', sign: (d) => proof(forger, d, author.ref().verificationMethod) });
  const file = textBlock(sample('text/markdown'), world.entries, XML);
  const online = await t.adapter.readCarried(file, { resolve: async (did) => (did === author.did ? history(author) : null) });
  failed(t, 'once resolved', online); t.axes(online.report ?? {}, { outcome: 'invalid', identity: 'failed' }, 'once resolved');
  const offline = await t.adapter.readCarried(file, {});
  t.ok(offline.overall !== 'verified', 'offline: the file passed'); t.axes(offline.report ?? {}, { identity: 'incomplete', outcome: 'incomplete' }, 'offline');
});
r_('T7-026', 'A carrier or comment that is not the last version’s', async (t) => {
  const p = png(), q = py(), j = doc(), c = piece('text/csv', 'a,b\n1,2\n');
  failed(t, 'a PNG version in a text block', await read(t, p, textBlock(p.version, p.entries, {})));
  failed(t, 'a Python version in // comments', await read(t, q, textBlock(q.version, q.entries, { prefix: '// ' })));
  failed(t, 'a JSON version in a trailer', await read(t, j, trailer(j.version, j.entries)));
  failed(t, 'a CSV version, which has no carrier', await read(t, c, textBlock(c.version, c.entries, {})));
});
r_('T7-027', 'A JSON member that is not the last', async (t) => {
  const p = doc('{"a":1,"b":2}');
  const r = await read(t, p, utf8(`{"a":1,"originalLog":${JSON.stringify(p.entries)},"b":2}`));
  failed(t, 'the file', r); t.ok(r.log !== 'invalid' && !!r.report, 'its log was not read'); t.axes(r.report ?? {}, { history: 'valid', identity: 'complete' }, 'its log');
});
r_('T7-031', 'What a reader calls a carried file', async (t) => {
  const p = md(); const r = await read(t, p, carry(p.version, p.entries, p.mediaType));
  t.ok(!/bundle|package/i.test(String(r.kind ?? '')), `called a ${r.kind}`); t.ok(r.completeness !== 'complete', 'called complete');
});
const again = (id, title) => r_(id, title, async (t) => {
  const p = md(); const file = carry(p.version, p.entries, p.mediaType); let asked = 0;
  const resolve = async (did) => { asked++; return did === p.author.did ? history(p.author) : null; };
  passes(t, 'read with the opt-in', await t.adapter.readCarried(file, { resolve }), p);
  t.ok(asked >= 1, 'the opted-in read asked no resolver');
  const before = asked; const r = await t.adapter.readCarried(file, {});
  t.equal(asked, before, 'resolver requests after the read without an opt-in');
  t.ok(r.overall !== 'verified', 'the second read passed with no opt-in');
  for (const e of p.entries) t.status(r.report ?? {}, e, 'unchecked');
});
again('T7-042', 'An opt-in covers one read');
r_('T7-044', 'A carried checkpoint from before the anchoring entry', async (t) => {
  const a = anchored({ before: (w) => w.entry((s) => w.version(s, sample('text/markdown'), 'text/markdown')) });
  const entries = a.world.entries.slice(0, -1); const p = { author: a.author, version: sample('text/markdown'), entries };
  const r = await read(t, p, textBlock(p.version, entries, XML)); passes(t, 'the file', r, p);
  t.axes(r.report ?? {}, { bitcoin: 'not-read' });
});
