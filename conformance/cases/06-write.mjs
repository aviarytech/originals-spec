// Programs that put a log on a file (6.1, 12.6), or make a bundle (6.5).
import { rule } from '../lib/harness.mjs';
import { judgeBlock, strict } from '../lib/judge.mjs';
import { Bitcoin, carry, Chain, COMMENT, concat, digest, logBytes, Original, PLAIN, utf8, Website } from '../lib/make.mjs';
import { unzip } from '../lib/zip.mjs';
import { plain } from './_kit.mjs';
import { text } from './_write.mjs';

const CARRY = { needs: ['carry'] }, PACK = { needs: ['pack'] }, b64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const PNG = b64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=='), GIF = b64('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), JPEG = b64('/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle r="4"/></svg>';
const FILES = { 'image/png': PNG, 'image/jpeg': JPEG, 'image/gif': GIF, 'text/plain': text, 'text/html': utf8('<!doctype html><title>x</title><p>Harbor</p>'), 'text/markdown': utf8('# Harbor\n\nat dawn'), 'image/svg+xml': utf8(SVG) };
const ask = (t, file, mediaType, log) => t.adapter.carry({ file, mediaType, log: logBytes(log) });
const refuses = async (t, file, type, log, what) => { const r = await ask(t, file, type, log); t.ok(typeof r.refused === 'string' && r.refused && !r.file, `it made ${what}`); };
/** What a program may do where draft 4 leaves it open: refuse, or make a file with a good log block. */
const refusesOrCarries = async (t, file, type, log, signed = type) => { const r = await ask(t, file, type, log); if (!r.refused && t.ok(r.file, 'neither a file nor a refusal')) judgeBlock(t, r.file, file, signed, log); };

// ---------- 6.1, 12.6 ----------
for (const type of [...PLAIN, ...COMMENT]) rule('6.1', `putting the log on a ${type} file`, async (t) => {
  const file = FILES[type], o = plain({ file, mediaType: type }); o.rename('b'); const r = await ask(t, file, type, o.entries);
  if (t.ok(r.file, `it refused: ${r.refused}`)) judgeBlock(t, r.file, file, type, o.entries); t.tells(r, 'whole-history');
}, CARRY);
rule('12.6', 'characters that an entry line must not hold', async (t) => {
  const file = FILES['text/html'], words = ['-->', '<!--', '--', '---', '----', '-\u002d-->', 'é', '🌊', '\u007f', '\u2028', '\\', '\\u002d', '"', '\n', '\u0000', '</script>', '=====END ORIGINAL====='];
  const o = new Original(new Website(), { file, mediaType: 'text/html', state: { name: words.join(''), metadata: Object.fromEntries(words.map((w, i) => [w, words[words.length - 1 - i]])) } });
  const r = await ask(t, file, 'text/html', o.entries); if (t.ok(r.file, `it refused: ${r.refused}`)) judgeBlock(t, r.file, file, 'text/html', o.entries);
}, CARRY);
rule('6.1', 'files that end in a line feed, or hold nothing', async (t) => { for (const file of [utf8('a\n'), utf8('a\r\n\r\n'), utf8('')]) { const o = plain({ file }), r = await ask(t, file, 'text/plain', o.entries); if (t.ok(r.file, `it refused: ${r.refused}`)) judgeBlock(t, r.file, file, 'text/plain', o.entries); } }, CARRY);
rule('6.1', 'a file of a type that cannot carry a log', async (t) => { for (const type of ['application/pdf', 'application/json', 'image/webp', 'text/css']) await refuses(t, text, type, plain({ file: text, mediaType: type }).entries, `a ${type} file with a log on it`); }, CARRY);
rule('6.1', 'text that is not UTF-8', async (t) => { for (const type of ['text/plain', 'text/html', 'text/markdown', 'image/svg+xml']) { const file = concat(FILES[type], Uint8Array.of(0xe9, 0x0a)); await refuses(t, file, type, plain({ file, mediaType: type }).entries, `a ${type} file with a log on it`); } }, CARRY);
const END_MARK = { 'image/png': 12, 'image/jpeg': 2, 'image/gif': 1 };
for (const [type, n] of Object.entries(END_MARK)) rule('6.1', `an ${type} file without its end mark`, async (t) => { const file = FILES[type].slice(0, -n); await refuses(t, file, type, plain({ file, mediaType: type }).entries, 'a file with a log in the middle of the picture'); }, CARRY);
rule('6.1', 'a picture that only says the words of an end mark', async (t) => {
  const chunk = concat(Uint8Array.of(0, 0, 0, 14), utf8('tEXta\u0000'), FILES['image/png'].slice(-12), Uint8Array.of(0, 0, 0, 0)), png = concat(PNG.slice(0, 33), chunk, PNG.slice(33, -12));
  const gif = concat(GIF.slice(0, -1), Uint8Array.of(0x21, 0xfe, 1, 0x3b, 0)), jpeg = concat(Uint8Array.of(0xff, 0xd8, 0xff, 0xfe, 0, 4, 0xff, 0xd9), JPEG.slice(2, -2)); // each in a comment of its own format
  for (const [file, type] of [[png, 'image/png'], [gif, 'image/gif'], [jpeg, 'image/jpeg']]) await refuses(t, file, type, plain({ file, mediaType: type }).entries, `an ${type} with a log in the middle of the picture`);
}, CARRY);
const OPEN = {
  'text/html': { 'a tag': '<p title="', 'a tag name': '<p>Harbor <b', 'a style': '<style>p{}', 'a title': '<!doctype html><title>Harbor', 'a text box': '<textarea>Harbor' },
  'text/markdown': { 'a code block': '# Harbor\n\n```\nlet a = 1;', 'a code block of tildes': '~~~\nlet a = 1;\n' },
};
/** These are broken before the log goes on, and look the same after. So a program may refuse them, or put a good log block on them. */
const EITHER = {
  'text/html': { 'a script': '<p>x</p><script>let a = 1;', 'a comment': '<p>x</p><!-- note' }, 'text/markdown': { 'a comment': 'Harbor\n\n<!-- note', 'a script': 'Harbor\n\n<script>\nlet a = 1;' },
  'image/svg+xml': { 'a tag': SVG.slice(0, -3), 'a comment': `${SVG}<!-- note`, 'a CDATA part': `${SVG.slice(0, -6)}<text><![CDATA[x` },
};
for (const [type, files] of Object.entries(EITHER)) for (const [what, words] of Object.entries(files)) rule('6.1', `a ${type} file that ends inside ${what}`, async (t) => { const file = utf8(words); await refusesOrCarries(t, file, type, plain({ file, mediaType: type }).entries); }, CARRY);
for (const [type, files] of Object.entries(OPEN)) for (const [what, words] of Object.entries(files)) rule('6.1', `a ${type} file that ends inside ${what}`, async (t) => { const file = utf8(words); await refuses(t, file, type, plain({ file, mediaType: type }).entries, 'a file that programs show differently with its log'); }, CARRY);
rule('6.1', 'a file that the last entry does not name', async (t) => {
  const o = plain({ file: text }); o.file(utf8('noon')); await refuses(t, text, 'text/plain', o.entries, 'an older version with the newer log'); await refuses(t, utf8('dusk'), 'text/plain', o.entries, 'another file with this log');
  await refusesOrCarries(t, utf8('noon'), 'text/markdown', o.entries, 'text/plain'); // the signed type is the one that counts (6.2)
}, CARRY);
rule('6.1', 'a file that already has a log block', async (t) => { const o = plain({ file: text }), before = carry(text, o.entries); o.rename('b'); const r = await ask(t, before, 'text/plain', o.entries); if (!r.refused && t.ok(r.file, 'neither a file nor a refusal')) judgeBlock(t, r.file, text, 'text/plain', o.entries); }, CARRY);

// ---------- 6.5 ----------
/** Asks for a bundle, and compares what it holds. */
async function packs(t, o, files, { witness = null, identity = o.author.kind === 'website' ? o.author.log() : null } = {}) {
  const r = await t.adapter.pack({ log: logBytes(o.entries), identity, witness, files }); let held; try { held = unzip(r.bundle); } catch (e) { return t.ok(false, `the bundle cannot be read: ${r.refused ?? e.message}`); }
  const want = { 'did.jsonl': logBytes(o.entries), ...(identity ? { 'author/did.jsonl': identity } : {}), ...(witness ? { 'author/did-witness.json': witness } : {}), ...Object.fromEntries(files.map((f) => [`files/${digest(f)}`, f])) };
  t.equal([...held.keys()].filter((k) => !k.endsWith('/')).sort(), Object.keys(want).sort(), 'the files in the bundle');
  for (const [k, v] of Object.entries(want)) if (k.endsWith('.json') || k.endsWith('.jsonl')) { const values = (b) => { const s = b && new TextDecoder().decode(b).trim(); return s && (k.endsWith('.json') ? [strict(s)] : s.split('\n').map(strict)); }; t.equal(values(held.get(k)), values(v), k); } else t.ok(held.get(k) && Buffer.from(held.get(k)).equals(Buffer.from(v)), `${k} is not the file that was given`);
}
rule('6.5', 'a bundle with the log, the author’s history and every file', async (t) => { const o = plain({ file: text }), noon = utf8('noon'.repeat(5000)); o.file(noon); await packs(t, o, [text, noon]); }, PACK);
rule('6.5', 'a bundle without some of the files', async (t) => { const o = plain({ file: text }); await packs(t, o, []); }, PACK);
rule('6.5', 'a bundle for an Original by a Bitcoin identity', async (t) => { const o = new Original(new Bitcoin(new Chain()), { file: text }); await packs(t, o, [text]); }, PACK);
rule('6.5', 'a bundle with the approvals of witnesses', async (t) => { const author = new Website({ witnesses: 2 }), o = new Original(author, { file: text }); await packs(t, o, [text], { witness: utf8(JSON.stringify(author.witnessFile())) }); }, PACK);
