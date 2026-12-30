// Part 6 and 12.6: files that carry their log, and copies that differ.
import { rule } from '../lib/harness.mjs';
import { BEGIN, carry, clone, COMMENT, concat, END, entryLine, evidence, Original, PLAIN, resource, spoil, utf8, Website } from '../lib/make.mjs';
import { expect, named, plain } from './_kit.mjs';

const text = utf8('Harbor at dawn');
const isComment = (type) => COMMENT.includes(type);
/** Reads a file and compares the report's `file` with what is expected. */
async function open(t, o, file, want, { result = 'verified', what = '', ...options } = {}) {
  const r = await t.check(evidence(o, { file, ...options }));
  if (want.log !== false) t.is(r, 'result', result, what);
  for (const [k, v] of Object.entries(want)) t.is(r, `file.${k}`, v, what);
  return r;
}
const NOT = { log: true, status: 'no-match' }, NONE = { log: false };

// ---------- 6.1, 6.2 ----------
const PICTURES = { 'image/png': Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64'), 'image/jpeg': Uint8Array.of(0xff, 0xd8, 0xff, 0xd9), 'image/gif': utf8('GIF89a\u0001\u0000\u0001\u0000\u0000\u0000\u0000;') };
const bytesOf = (type) => new Uint8Array(PICTURES[type] ?? utf8({ 'text/html': '<!doctype html><title>x</title><p>Harbor</p>', 'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg"/>' }[type] ?? 'Harbor'));
for (const type of [...PLAIN, ...COMMENT]) {
  rule('6.1', `a ${type} file that carries its log`, async (t) => { const file = bytesOf(type), o = plain({ file, mediaType: type }); await open(t, o, carry(file, o.entries, { comment: isComment(type) }), { log: true, status: 'latest', version: o.last.versionId, shown: file }); });
  rule('6.2', `a ${type} file whose log block has the wrong form`, async (t) => { const file = bytesOf(type), o = plain({ file, mediaType: type }); await open(t, o, carry(file, o.entries, { comment: !isComment(type) }), NOT); });
}
rule('6.2', 'a real log after another file', async (t) => { const o = plain({ file: text }); await open(t, o, carry(utf8('Harbor at dusk'), o.entries), { ...NOT, shown: utf8('Harbor at dusk') }); });
rule('6.2', 'a file with one more line feed than the one that was signed', async (t) => { const o = plain({ file: text }); await open(t, o, carry(concat(text, utf8('\n')), o.entries), NOT); });
rule('6.2', 'the right digest with a wrong size in the log', async (t) => { const o = plain({ body: (e) => { e.state.resource = { ...resource(text), size: text.length + 1 }; } }); await open(t, o, carry(text, o.entries), NOT); });
rule('6.2', 'the right size with a wrong digest in the log', async (t) => { const o = plain({ body: (e) => { e.state.resource = { ...resource(utf8('Harbor at DAWN')) }; } }); await open(t, o, carry(text, o.entries), NOT); });
rule('6.2', 'an older version of the file', async (t) => { const o = plain({ file: text }); o.file(utf8('noon')); await open(t, o, carry(text, o.entries), { log: true, status: 'older', version: o.entries[0].versionId }); });
rule('6.2', 'a file that came back: the newest version that matches is meant', async (t) => { const o = plain({ file: text }); o.file(utf8('noon')); o.file(text); await open(t, o, carry(text, o.entries), { log: true, status: 'latest', version: o.last.versionId }); });
rule('6.2', 'only the name changed since: the file is still the latest version', async (t) => { const o = plain({ file: text }); o.rename('b'); await open(t, o, carry(text, o.entries), { log: true, status: 'latest', version: o.entries.map((e) => e.versionId) }); }); // both entries name that version of the file
rule('6.2', 'a version whose media type changed: the form goes by the type there', async (t) => {
  const o = plain({ file: text, mediaType: 'text/plain' }); o.file(text, {}, 'text/markdown');
  await open(t, o, carry(text, o.entries, { comment: true }), { log: true, status: 'latest', version: o.last.versionId }, { what: 'in a comment' });
  await open(t, o, carry(text, o.entries), { log: true, status: 'older', version: o.entries[0].versionId }, { what: 'in plain sight' });
});
rule('6.2', 'an empty file', async (t) => { const file = new Uint8Array(), o = plain({ file }); await open(t, o, carry(file, o.entries), { log: true, status: 'latest' }); });
rule('6.2', 'a file that matches a log with a bad signature is not proven', async (t) => { const o = plain({ file: text }), log = clone(o.entries); log[0].proof[1] = spoil(log[0].proof[1]); await open(t, o, carry(text, log), { log: true, status: 'not-proven' }, { result: 'invalid' }); });
rule('6.2', 'a file that matches an incomplete log is not proven', async (t) => { const o = plain({ file: text }); await open(t, o, carry(text, o.entries), { log: true, status: 'not-proven' }, { result: 'incomplete', identities: [] }); });
rule('6.2', 'a file whose log is one of two branches is not proven', async (t) => {
  const o = plain({ file: text }), b = o.rename('b', { push: false }), c = o.rename('c', { push: false });
  t.warns(await open(t, o, carry(text, [o.last, b]), { log: true, status: ['not-proven', 'no-match'] }, { copies: [[o.last, c]], result: 'incomplete' }), 'branches');
});
rule('6.2', 'a file that matches neither a good log nor a proven one', async (t) => { const o = plain({ file: text }); await open(t, o, carry(utf8('x'), o.entries), NOT, { result: 'incomplete', identities: [] }); });
rule('6.2', 'the log the result is about need not be the one in the file', async (t) => {
  const o = plain({ file: text }), first = [...o.entries]; o.file(utf8('noon'));
  await open(t, o, carry(text, first), { log: true, status: 'older', version: first[0].versionId }, { copies: [o.entries], what: 'a longer copy' });
  await open(t, o, carry(utf8('noon'), first), { log: true, status: 'latest', version: o.last.versionId }, { copies: [o.entries], what: 'a file that only the longer copy names' });
  const bad = clone(first); bad[0].proof[0] = spoil(bad[0].proof[0]);
  await open(t, o, carry(text, bad), { log: true, status: 'older' }, { copies: [o.entries], what: 'a bad log in the file, and a good one elsewhere' });
});
rule('6.2', 'a false log after a real file, with the real log at hand', async (t) => { const o = plain({ file: text }), p = new Original(new Website(), { file: utf8('other') }); await open(t, p, carry(text, p.entries), NOT, { copies: [o.entries] }); });
rule('6.2', 'a file with two log blocks: what is left matches nothing', async (t) => {
  const o = plain({ file: text }), once = carry(text, o.entries), p = plain({ file: once, mediaType: 'text/plain' }); // signed with the first block still on it, which 6.1 forbids
  await open(t, p, carry(once, p.entries), NOT); await open(t, o, carry(once, o.entries), NOT, { what: 'the same block twice' });
});
rule('6.2', 'on Bitcoin, a version that counted is proven although the log is incomplete now', async (t) => {
  const { chain, o, sat, author } = named({ file: text }); chain.inscribe(sat, o.entries); const early = author.log(); author.replace(); o.file(utf8('noon')); chain.inscribe(sat, [o.last]);
  const r = await open(t, o, carry(text, o.entries), { log: true, status: 'latest', version: o.entries[0].versionId }, { bitcoin: chain.read(), identities: [early], result: 'incomplete' }); t.is(r, 'version', o.entries[0].versionId);
  await open(t, o, carry(utf8('noon'), o.entries), NOT, { bitcoin: chain.read(), identities: [early], result: 'incomplete', what: 'a version that has not counted' });
});
rule('6.2', 'on Bitcoin, a version that is only in the copy has not counted', async (t) => {
  const { chain, o, sat } = named({ file: text }); chain.inscribe(sat, o.entries); o.file(utf8('noon')); await open(t, o, carry(utf8('noon'), o.entries), NOT, { bitcoin: chain.read() });
});

// ---------- 6.3 ----------
rule('6.3', 'the longest verified copy is used', async (t) => {
  const o = plain(), one = [...o.entries]; o.rename('b'); const two = [...o.entries]; o.rename('c');
  for (const [log, copies] of [[one, [two, o.entries]], [two, [o.entries, one]], [o.entries, [one, two]]]) { const r = await expect(t, o, 'verified', { log, copies }); t.is(r, 'version', o.last.versionId); t.warns(r, 'branches', false); }
});
rule('6.3', 'a copy that is not verified changes nothing, with a warning', async (t) => {
  const o = plain(), one = [...o.entries]; o.rename('b'); const bad = clone(o.entries); bad[1].proof[0] = spoil(bad[1].proof[0]);
  const r = await expect(t, o, 'verified', { log: one, copies: [bad] }); t.is(r, 'version', one[0].versionId); t.warns(r, 'copy-not-used');
});
rule('6.3', 'a copy that cannot be read as a log is left out', async (t) => {
  const o = plain(), r = await expect(t, o, 'verified', { copies: [utf8('{"a":1.0}\n'), utf8('not a log\n'), new Uint8Array()] }); t.warns(r, 'branches', false); t.is(r, 'version', o.last.versionId);
});
rule('6.3', 'the copy asked about is not a log: another copy does not mend it', async (t) => { const o = plain(); await expect(t, o, 'invalid', { log: utf8(`${entryLine(o.last)}`), copies: [o.entries] }); });
rule('6.3', 'the log of another Original changes nothing', async (t) => { const o = plain(), p = new Original(o.author); p.rename('b'); const r = await expect(t, o, 'verified', { copies: [p.entries] }); t.is(r, 'version', o.last.versionId); t.warns(r, 'branches', false); });
rule('6.3', 'no copy is verified: the result is for the copy asked about', async (t) => {
  const o = plain(); o.rename('b'); o.author.replace(); const bad = clone(o.entries); bad[1].proof[0] = spoil(bad[1].proof[0]); // the good copy needs one more entry (4.5)
  await expect(t, o, 'incomplete', { copies: [bad] }); await expect(t, o, 'invalid', { log: bad, copies: [o.entries] });
});
rule('6.3', 'an unknown method in another copy changes nothing', async (t) => { const o = plain(), c = clone(o.entries); c[0].parameters.method = 'og:9.9'; await expect(t, o, 'verified', { copies: [c] }); });

// ---------- 6.4 ----------
rule('6.4', 'a file without a log', async (t) => { const o = plain({ file: text }); await open(t, o, text, NONE); await open(t, o, new Uint8Array(), NONE); });
rule('6.4', 'a file without its log still matches a copy of the log', async (t) => {
  const o = plain({ file: text }); o.file(utf8('noon')); const r = await t.check(evidence(o, { files: [utf8('noon'), text, utf8('dusk')] })); t.is(r, 'result', 'verified'); t.list(r, 'files', ['latest', 'older', 'no-match']);
});

// ---------- 12.6 ----------
const broken = [
  ['no last line feed', (f, l) => carry(f, l).slice(0, -1)],
  ['one more line feed at the end', (f, l) => carry(f, l, { tail: '\n' })],
  ['words after the block', (f, l) => carry(f, l, { tail: 'the end' })],
  ['no line feed before the block', (f, l) => carry(f, l, { head: '' })],
  ['CR LF line ends', (f, l) => carry(f, l, { head: '\r\n', eol: '\r\n' })],
  ['a space after the BEGIN marker', (f, l) => carry(f, l, { lines: (x) => x.map((y) => (y === BEGIN ? `${y} ` : y)) })],
  ['a BEGIN marker with four signs', (f, l) => carry(f, l, { lines: (x) => x.map((y) => (y === BEGIN ? y.slice(1) : y)) })],
  ['no BEGIN marker', (f, l) => carry(f, l, { lines: (x) => x.slice(1) })],
  ['no END marker', (f, l) => carry(f, l, { lines: (x) => x.slice(0, -1) })],
  ['no entries', (f) => carry(f, [])],
  ['a bare < in an entry', (f, l) => carry(f, [entryLine(l[0]).replace('\\u003c', '<')])],
  ['a bare > in an entry', (f, l) => carry(f, [entryLine(l[0]).replace('\\u003e', '>')])],
  ['two hyphens in a row in an entry', (f, l) => carry(f, [entryLine(l[0]).replace('-\\u002d', '--')])],
  ['a letter outside ASCII in an entry', (f, l) => carry(f, [entryLine(l[0]).replace('\\u00e9', 'é')])],
  ['a tab in an entry', (f, l) => carry(f, [entryLine(l[0]).replace(',', ',\t')])],
  ['a comment that is opened and not closed', (f, l) => carry(f, l, { comment: true, lines: (x) => x.slice(0, -1) }), 'plain'],
  ['a comment that is closed and not opened', (f, l) => carry(f, l, { comment: true, lines: (x) => x.slice(1) })],
  ['the comment opens on the line of the BEGIN marker', (f, l) => carry(f, l, { comment: true, lines: ([a, b, ...x]) => [`${a}${b}`, ...x] })],
];
for (const [title, make, plainBlock] of broken) rule('12.6', `not a log block: ${title}`, async (t) => {
  const type = title.includes('comment') ? 'text/html' : 'text/plain', o = new Original(new Website(), { file: text, mediaType: type, state: { metadata: { x: '<é> --' } } });
  await open(t, o, carry(text, o.entries, { comment: isComment(type) }), { log: true, status: 'latest' }, { what: 'the unbroken block' });
  // An opened comment that is never closed ends like a plain block, so the "<!--" belongs to the file, which then matches nothing.
  await open(t, o, make(text, o.entries), plainBlock ? NOT : NONE);
});
rule('12.6', 'the nearest BEGIN marker counts, and an earlier one belongs to the file', async (t) => { const file = utf8(`${BEGIN}\nnot an entry <\n${END}\n`), o = plain({ file }); await open(t, o, carry(file, o.entries), { log: true, status: 'latest' }); });
rule('12.6', 'a second BEGIN marker inside the block', async (t) => { const o = plain({ file: text }); o.rename('b'); await open(t, o, carry(text, o.entries, { lines: ([a, b, ...x]) => [a, b, BEGIN, ...x] }), NOT, { result: 'invalid' }); });
rule('12.6', 'a line between the markers that is not an entry', async (t) => { const o = plain({ file: text }); await open(t, o, carry(text, ['hello', ...o.entries]), { log: true }, { result: 'invalid' }); await open(t, o, carry(text, [o.entries[0], '']), { log: true }, { result: 'invalid', what: 'an empty line' }); });
rule('12.6', 'characters written as escapes', async (t) => {
  const o = new Original(new Website(), { file: text, state: { name: '🌊 <!-- é --> ---', metadata: { '--<': '\u007f\u2028' } } }), file = carry(text, o.entries);
  await open(t, o, file, { log: true, status: 'latest' });
  await open(t, o, carry(text, o.entries.map((e) => entryLine(e).replace(/\\u([0-9a-f]{4})/g, (_, h) => `\\u${h.toUpperCase()}`))), { log: true, status: 'latest' }, { what: 'capital hexadecimal digits' });
});
