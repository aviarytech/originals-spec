// 6.5, 6.6, 9.1 and part 10: bundles that a reader opens.
import { rule } from '../lib/harness.mjs';
import { Bitcoin, Chain, clone, didDocument, digest as hash, evidence, Original, resource, spoil, utf8, Website } from '../lib/make.mjs';
import { zip } from '../lib/zip.mjs';
import { named, plain } from './_kit.mjs';

const text = utf8('Harbor at dawn'), OPEN = { needs: ['bundle'] };
const seen = new WeakMap(), digest = (b) => { if (!seen.has(b)) seen.set(b, hash(b)); return seen.get(b); }; // some files here are big
const at = (bytes) => `files/${digest(bytes)}`, log = (o, n) => ({ name: 'did.jsonl', bytes: utf8(o.entries.slice(0, n).map((e) => JSON.stringify(e) + '\n').join('')) }), history = (a, n) => ({ name: 'author/did.jsonl', bytes: a.log(n) });
const file = (bytes, more) => ({ name: at(bytes), bytes, ...more });
/** What a good bundle of `o` holds. */
const holds = (o, ...files) => [log(o), ...(o.author.kind === 'website' ? [history(o.author)] : []), ...files.map((f) => file(f))];
/** Opens a bundle. What a reader learns from it comes from the bundle alone, unless `options` says what else it holds. */
const open = (t, o, entries, options = {}) => t.check({ ...evidence(o, { identities: [], ...options }), log: undefined, bundle: entries instanceof Uint8Array ? entries : zip(entries) }, 'bundle');
const MATCH = ['latest', 'older'];
const status = (t, r, bytes, expected, what = 'the file') => { if (!t.gives('bundle.files')) return t.lacks.add('bundle.files'); const s = r.bundle?.files?.[digest(bytes)]; return t.ok([expected].flat().includes(s), `${what} is "${s}", expected ${[expected].flat().join(' or ')}`); };
const turned = (t, r) => (t.gives('bundle.refused') ? r.bundle?.refused === true : r.result === null);
const refused = (t, r, what) => { t.is(r, 'bundle.refused', true, what); t.ok(r.result === null, 'a refused bundle has a result'); };
/** The rule says what a reader refuses, and not whether the rest of the bundle can still be read. So either will do, as long as this file is not taken. */
const notTaken = (t, r, bytes, what) => { if (!turned(t, r)) status(t, r, bytes, ['missing', undefined], what); };

// ---------- 6.5 ----------
for (const [title, how, options] of [['stored as it is', {}], ['packed', { deflate: true }], ['written with the sizes after each file', { deflate: true, stream: true }], ['with times in extra fields, and a comment at its end', { extra: Uint8Array.of(0x55, 0x54, 5, 0, 1, 0, 0, 0, 0) }, { comment: 'made by a test' }]]) rule('6.5', `a bundle, ${title}`, async (t) => {
  const o = plain({ file: text }); o.file(utf8('noon')); const r = await open(t, o, zip(holds(o, text, utf8('noon')).map((e) => ({ ...e, ...how })), options));
  t.is(r, 'bundle.refused', false); t.is(r, 'result', 'verified'); t.is(r, 'version', o.last.versionId); t.is(r, 'author.did', o.author.did); status(t, r, text, 'older'); status(t, r, utf8('noon'), 'latest');
}, OPEN);
rule('6.5', 'the files in any order, and folders with a line of their own', async (t) => {
  const o = plain({ file: text }), all = holds(o, text); for (const e of [[...all].reverse(), [{ name: 'files/' }, { name: 'author/' }, ...all]]) { const r = await open(t, o, e); t.is(r, 'result', 'verified'); status(t, r, text, 'latest'); }
}, OPEN);
rule('6.5', 'a file of a type that cannot carry a log', async (t) => { const f = utf8('%PDF-1.7'), o = plain({ file: f, mediaType: 'application/pdf' }), r = await open(t, o, holds(o, f)); t.is(r, 'result', 'verified'); status(t, r, f, 'latest'); }, OPEN);
rule('6.5', 'no history of the author, or that of someone else', async (t) => {
  const o = plain({ file: text }), other = new Website();
  for (const e of [[log(o), file(text)], [log(o), history(other), file(text)]]) { const r = await open(t, o, e); t.is(r, 'result', 'incomplete'); status(t, r, text, 'not-proven'); }
}, OPEN);
rule('6.5', 'the history of the author is in the bundle under another name', async (t) => { const o = plain({ file: text }), r = await open(t, o, [log(o), { ...history(o.author), name: 'did-author.jsonl' }, file(text)]); if (!turned(t, r)) t.is(r, 'result', 'incomplete'); }, OPEN);
rule('6.5', 'a bundle without a log', async (t) => { const o = plain({ file: text }), r = await open(t, o, [history(o.author), file(text)]); t.ok(r.result === null, 'there is nothing to check'); }, OPEN);
rule('6.5', 'a log that breaks a rule', async (t) => { const o = plain({ file: text }), e = clone(o.entries); e[0].proof[0] = spoil(e[0].proof[0]); const r = await open(t, o, [log({ entries: e }), history(o.author), file(text)]); t.is(r, 'result', 'invalid'); status(t, r, text, 'not-proven'); }, OPEN);
rule('6.5', 'a Bitcoin identity is read from Bitcoin, and not from the bundle', async (t) => {
  const chain = new Chain(), a = new Bitcoin(chain), o = new Original(a, { file: text }), all = [log(o), file(text)];
  const r = await open(t, o, all, { bitcoin: chain.read() }); t.is(r, 'result', 'verified'); status(t, r, text, 'latest');
  const doc = { name: 'author/did.jsonl', bytes: utf8(JSON.stringify({ versionId: a.versionId, versionTime: '2026-01-01T00:00:00Z', parameters: {}, state: didDocument(a.did, a.keys), proof: [] }) + '\n') };
  t.is(await open(t, o, [...all, doc]), 'result', 'incomplete', 'without anything from Bitcoin');
}, OPEN);
rule('6.5', 'what is on the sat is read from Bitcoin', async (t) => {
  const { chain, o, sat } = named({ file: text }), all = holds(o, text); t.is(await open(t, o, all), 'result', 'incomplete', 'without anything from Bitcoin');
  chain.inscribe(sat, o.entries); const r = await open(t, o, all, { bitcoin: chain.read() }); t.is(r, 'result', 'verified'); t.is(r, 'bitcoin.sat', sat); status(t, r, text, 'latest');
}, OPEN);

const witnessed = () => { const a = new Website({ witnesses: 2 }), o = new Original(a, { file: text }); return { a, o, all: holds(o, text) }; };
const approvals = (a, change = (x) => x) => ({ name: 'author/did-witness.json', bytes: utf8(JSON.stringify(change(a.witnessFile(), a))) });
rule('4.4', 'a website identity whose history uses witnesses', async (t) => {
  const { a, o, all } = witnessed(); t.is(await open(t, o, [...all, approvals(a)]), 'result', 'verified');
  t.is(await open(t, o, all), 'result', 'incomplete', 'without the witness file');
}, OPEN);
rule('4.4', 'witnesses who approved only the newest version, and with it the ones before', async (t) => { const { a, o } = witnessed(); a.list({ ...a.keys }); t.is(await open(t, o, [...holds(o, text), approvals(a, (w) => w.slice(1))]), 'result', 'verified'); }, OPEN);
rule('4.4', 'a witness file that does not approve the history', async (t) => {
  for (const [what, change] of [['one of the two witnesses', (w) => { w[0].proof.pop(); return w; }], ['one witness twice', (w) => { w[0].proof[1] = w[0].proof[0]; return w; }], ['one witness, and someone else', (w, a) => { const b = new Website({ witnesses: 1 }); b.entries = a.entries; w[0].proof[1] = b.witnessFile()[0].proof[0]; return w; }], ['a bad signature', (w) => { w[0].proof[1] = spoil(w[0].proof[1]); return w; }], ['another version', (w) => { w[0].versionId = '1-QmNNacPdBUNYHJ9PSLGSmgbXBmffkFxuekPdFtcEHfJjDL'; return w; }]]) {
    const { a, o, all } = witnessed(); t.is(await open(t, o, [...all, approvals(a, change)]), 'result', ['incomplete', 'invalid'], what);
  }
}, OPEN);

// ---------- 9.1 ----------
rule('9.1', 'files that are not in the bundle are missing, and the result stays', async (t) => {
  const o = plain({ file: text }); o.file(utf8('noon')); let r = await open(t, o, holds(o, utf8('noon'))); t.is(r, 'result', 'verified'); status(t, r, text, 'missing', 'the one left out'); status(t, r, utf8('noon'), 'latest', 'the one that is there');
  r = await open(t, o, holds(o)); t.is(r, 'result', 'verified'); status(t, r, text, 'missing'); status(t, r, utf8('noon'), 'missing');
}, OPEN);
rule('9.1', 'a file with other bytes than its name says', async (t) => { const o = plain({ file: text }), r = await open(t, o, [...holds(o), { name: at(text), bytes: utf8('Harbor at dusk') }]); if (!turned(t, r)) { t.is(r, 'result', 'verified'); status(t, r, text, ['no-match', 'missing']); } }, OPEN);
rule('9.1', 'two files of the log, each under the name of the other', async (t) => { const o = plain({ file: text }), noon = utf8('noon'); o.file(noon); const r = await open(t, o, [...holds(o), { name: at(text), bytes: noon }, { name: at(noon), bytes: text }]); if (!turned(t, r)) for (const f of [text, noon]) status(t, r, f, ['no-match', 'missing']); }, OPEN);
rule('9.1', 'a file that the log does not name', async (t) => { const o = plain({ file: text }), r = await open(t, o, holds(o, text, utf8('dusk'))); t.is(r, 'result', 'verified'); status(t, r, text, 'latest'); status(t, r, utf8('dusk'), 'no-match', 'the other file'); }, OPEN);
rule('9.1', 'the right bytes with a wrong size in the log', async (t) => { const o = plain({ body: (e) => { e.state.resource = { ...resource(text), size: 15 }; } }), r = await open(t, o, holds(o, text)); t.is(r, 'result', 'verified'); status(t, r, text, ['no-match', 'missing']); }, OPEN);

// ---------- 6.6 ----------
const badNames = { 'an absolute path': (n) => `/${n}`, 'a path that goes up and comes back': (n) => `files/../${n}`, 'a path that goes up': (n) => `../${n}`, 'a path that starts with a drive letter': (n) => `C:/${n}`, 'an absolute path with backslashes': (n) => `\\${n.replaceAll('/', '\\')}`, 'a path that goes up, with backslashes': (n) => `..\\${n.replaceAll('/', '\\')}` };
for (const [what, bad] of Object.entries(badNames)) rule('6.6', `a name that is ${what}`, async (t) => {
  const o = plain({ file: text }); notTaken(t, await open(t, o, [...holds(o), { name: bad(at(text)), bytes: text }]), text);
  const [l, ...rest] = holds(o, text), r = await open(t, o, [{ ...l, name: bad(l.name) }, ...rest]); t.ok(r.result === null, 'a log under such a name was read');
}, OPEN);
rule('6.6', 'a link', async (t) => {
  // The bytes of a link are the name it points to. A reader that takes the link for a plain file finds the file that was signed.
  const target = utf8('did.jsonl'), o = plain({ file: target }); notTaken(t, await open(t, o, [...holds(o), file(target, { link: true })]), target, 'the link');
  const [l, a] = holds(o), r = await open(t, o, [{ ...l, name: 'files/log' }, { name: 'did.jsonl', bytes: utf8('files/log'), link: true }, a]); t.ok(r.result === null, 'a log behind a link was read');
}, OPEN);
rule('6.6', 'a name that is there twice', async (t) => {
  const o = plain({ file: text }), [l, a, f] = holds(o, text);
  notTaken(t, await open(t, o, [l, a, f, f]), text, 'the file with the same bytes twice');
  for (const pair of [[f, { ...f, bytes: utf8('dusk') }], [{ ...f, bytes: utf8('dusk') }, f]]) notTaken(t, await open(t, o, [l, a, ...pair]), text, 'the file with two contents');
  t.ok((await open(t, o, [l, a, f, l])).result === null, 'one of two logs was read');
  t.ok((await open(t, o, [l, a, a, f])).result !== 'verified', 'one of two histories of the author was used');
}, OPEN);
for (const [where, place] of [['first', (all, x) => [x, ...all]], ['in the middle', ([a, ...all], x) => [a, x, ...all]], ['last', (all, x) => [...all, x]]]) rule('6.6', `a file that the list at the end leaves out, ${where}`, async (t) => {
  const o = plain({ file: text }), good = holds(o, text); for (const x of [file(utf8('dusk')), log(plain())]) refused(t, await open(t, o, place(good, { ...x, hidden: true })));
}, OPEN);
const other = { name: (f) => ({ name: f.name.slice(0, -1) + (f.name.endsWith('x') ? 'y' : 'x') }), size: (f) => ({ size: f.bytes.length + 1 }), 'packed size': (f) => ({ packed: f.bytes.length - 1 }), checksum: () => ({ crc: 1 }), 'way of packing': () => ({ method: 8 }) };
for (const [what, change] of Object.entries(other)) rule('6.6', `the list and the file itself give a different ${what}`, async (t) => {
  const o = plain({ file: text }), good = holds(o, text); t.is(await open(t, o, good), 'bundle.refused', false, 'the good bundle');
  for (const where of ['own', 'list']) for (const i of [0, 2]) refused(t, await open(t, o, good.map((e, n) => (n === i ? { ...e, [where]: change(e) } : e))), `one where ${where === 'own' ? 'the header' : 'the list'} is wrong for ${i ? 'a file' : 'the log'}`);
}, OPEN);
rule('6.6', 'a size or a checksum that is wrong in both places', async (t) => {
  const o = plain({ file: text }), good = holds(o, text); for (const deflate of [true, false]) for (const both of [{ crc: 1 }, { size: 5 }, { size: 5000 }]) refused(t, await open(t, o, good.map((e, n) => (n === 2 ? { ...e, deflate, both } : e))), `a ${deflate ? 'packed' : 'stored'} file with ${JSON.stringify(both)}`);
}, OPEN);
rule('6.6', 'two lines in the list for one file', async (t) => { const o = plain({ file: text }), good = holds(o); refused(t, await open(t, o, [...good, { name: 'files/x', bytes: text }, { name: at(text), bytes: text, sameAs: 'files/x' }])); }, OPEN);
rule('6.6', 'a bundle that is cut short, and bytes that are no bundle', async (t) => {
  const o = plain({ file: text }), whole = zip(holds(o, text)); for (const b of [whole.slice(0, -1), whole.slice(0, whole.length / 2), whole.slice(100), utf8('not a ZIP file'), new Uint8Array()]) { const r = await open(t, o, b); t.ok(r.result === null, `${b.length} bytes gave a result`); }
}, OPEN);

rule('6.6', 'an older log in a bundle does not replace the one the reader holds', async (t) => {
  const o = plain({ file: text }), [l, a, f] = [log(o), history(o.author), file(text)]; o.file(utf8('noon'));
  const r = await open(t, o, [l, a, f], { copies: [o.entries] }); t.is(r, 'result', 'verified'); t.is(r, 'version', o.last.versionId); status(t, r, text, 'older'); status(t, r, utf8('noon'), 'missing');
}, OPEN);
rule('6.6', 'an older history of the author does not replace the one the reader holds', async (t) => {
  const o = plain({ file: text }), all = holds(o, text); o.author.replace(); // the newer history has removed both keys (4.5)
  const r = await open(t, o, all, { identities: [o.author] }); t.is(r, 'result', 'incomplete'); t.is(r, 'identity.version', o.author.versionId); status(t, r, text, 'not-proven');
  t.is(await open(t, o, all), 'result', 'verified', 'a reader that holds nothing else');
}, OPEN);
rule('6.6', 'a rival history of the author does not replace the one the reader holds', async (t) => {
  const a = new Website(), rival = a.fork(1), o = new Original(a, { file: text }); a.list({ ...a.keys }); rival.list({ ...a.keys }, { alsoKnownAs: ['https://x.example'] });
  const r = await open(t, o, [log(o), history(rival), file(text)], { identities: [a] }); t.is(r, 'result', 'incomplete'); t.warns(r, 'histories-disagree');
}, OPEN);

// ---------- 10 ----------
const MiB = 1024 * 1024;
rule('10', 'a bundle of 20,000 files, and one of more', async (t) => {
  const many = Array.from({ length: 20_001 }, (_, i) => utf8(`file ${i}`)).map((bytes) => ({ bytes, name: at(bytes) })).sort((a, b) => (a.name < b.name ? -1 : 1)), last = many.at(-1), o = plain({ file: last.bytes });
  const r = await open(t, o, [log(o), history(o.author), ...many.slice(-19_998)]); t.is(r, 'result', 'verified'); status(t, r, last.bytes, 'latest', 'the last of 20,000 files');
  // A reader may get the files that the log names first, so this one may be there. What it may not do is read them all.
  const s = await open(t, o, [log(o), history(o.author), ...many]); if (!turned(t, s)) { status(t, s, last.bytes, ['latest', 'missing', undefined]); if (t.gives('bundle.files')) { const got = Object.values(s.bundle?.files ?? {}).filter((x) => x !== 'missing').length; t.ok(got <= 20_000, `it read ${got} files, besides the log and the history`); } }
}, OPEN);
rule('10', 'a bundle of 512 MiB unpacked, and one of more', async (t) => {
  const big = new Uint8Array(512 * MiB + 1), small = big.subarray(0, 511 * MiB), o = plain({ file: small }), base = [log(o), history(o.author), file(small, { deflate: true })], rest = utf8('x'.repeat(512 * MiB - base.reduce((n, e) => n + e.bytes.length, 0)));
  const r = await open(t, o, [base[0], base[1], file(rest, { deflate: true }), base[2]]); t.is(r, 'result', 'verified'); status(t, r, small, 'latest', 'the file in a bundle of exactly 512 MiB');
  const p = plain({ file: big }); notTaken(t, await open(t, p, [log(p), history(p.author), file(big, { deflate: true })]), big, 'a file of 512 MiB and one byte');
}, OPEN);
