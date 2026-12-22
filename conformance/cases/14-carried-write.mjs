// Writing a carried file (P7.15, P7.16, P14.14 to P14.17). A writer may put the
// carrier in only where the format's own parser reads it as a comment.
import { row, World, webvh, utf8, concat, clone, digest, descriptor, anchored, jcs } from './_kit.mjs';
import { piece, writes, wontWrite, attempt } from './_carried.mjs';
import { sample, TEXT, TRAILER, JSON_MEMBER } from '../lib/carriers.mjs';

const w_ = (id, title, run, needs = ['writeCarried', 'readCarried']) => row(id, title, run, { needs });
const of = (m, text) => piece(m, text);

w_('T14-059', 'Every listed type with an ordinary ending', async (t) => {
  for (const m of [...TRAILER, ...Object.keys(TEXT), ...JSON_MEMBER]) await writes(t, m, of(m));
});
w_('T14-038', 'YAML ending in a block scalar, Markdown ending in an open fence', async (t) => {
  await wontWrite(t, 'a YAML literal block scalar', of('application/yaml', 'harbor: |\n  at dawn\n'));
  await wontWrite(t, 'a YAML folded block scalar', of('application/yaml', 'a: 1\nharbor: >-\n  at dawn\n'));
  await wontWrite(t, 'an open backtick fence', of('text/markdown', '# Harbor\n\n```js\nconst a = 1;\n'));
  await wontWrite(t, 'an open tilde fence', of('text/markdown', '# Harbor\n\n~~~\nconst a = 1;\n'));
  await writes(t, 'a closed fence', of('text/markdown', '# Harbor\n\n```js\nconst a = 1;\n```\n'));
});
w_('T14-043', 'A version that is not valid UTF-8', async (t) => {
  await wontWrite(t, 'a stray byte', of('text/plain', concat(utf8('Harbor '), Uint8Array.of(0xff), utf8('\n'))));
  await wontWrite(t, 'an encoded surrogate', of('text/plain', concat(utf8('Harbor '), Uint8Array.of(0xed, 0xa0, 0x80), utf8('\n'))));
  await writes(t, 'a leading byte order mark', of('text/plain', '\ufeffHarbor at dawn.\n'));
});
const page = (inside) => `<!doctype html>\n<html><head><title>Harbor</title></head><body><p>At dawn.</p>${inside}`;
w_('T14-056', 'HTML ending inside script, style, textarea or pre', async (t) => {
  for (const [what, inside] of [['script', '<script>let a = 1;\n'], ['style', '<style>p { color: navy }\n'], ['textarea', '<textarea>dawn\n']]) await wontWrite(t, `an open ${what}`, of('text/html', page(inside)));
  await writes(t, 'an open pre', of('text/html', page('<pre>dawn\n')));
  await writes(t, 'a closed script', of('text/html', page('<script>let a = 1;</script>\n')));
});
w_('T14-058', 'HTML ending inside a tag, a processing instruction or raw text', async (t) => {
  for (const [what, inside] of [['an open tag', '<img alt="dawn"\n'], ['an open attribute value', '<img alt="dawn\n'], ['a processing instruction', '<?php echo 1;\n'], ['an open comment', '<!-- dawn\n'], ['an open iframe', '<iframe>dawn\n'], ['an open noembed', '<noembed>dawn\n'], ['an open noframes', '<noframes>dawn\n']]) await wontWrite(t, what, of('text/html', page(inside)));
});
w_('T14-057', 'A last line that ends in a continuation', async (t) => {
  await wontWrite(t, 'shell', of('text/x-shellscript', 'echo dawn \\\n'));
  // A backslash at the end of the last line joins it to the blank line that ends the version, or to the first comment line.
  await wontWrite(t, 'C', of('text/x-c', '#define HARBOR 1 \\'));
  await wontWrite(t, 'C++ in a comment', of('text/x-c++', 'int a;\n// dawn \\'));
});
const open = {
  'text/javascript': 'const a = 1; /* dawn\n', 'application/typescript': 'const a = 1; /* dawn\n', 'text/x-c': 'int a; /* dawn\n', 'text/x-c++': 'int a; /* dawn\n', 'text/x-java-source': 'class A {} /* dawn\n',
  'text/x-go': 'package a /* dawn\n', 'text/x-rust': 'fn a() {} /* dawn\n', 'text/x-swift': 'let a = 1 /* dawn\n', 'text/x-kotlin': 'val a = 1 /* dawn\n', 'text/x-python': 'a = """dawn\n', 'text/x-shellscript': "echo 'dawn\n",
  'application/yaml': 'a: "dawn\n', 'application/toml': 'a = """dawn\n', 'application/sql': 'SELECT 1; /* dawn\n', 'text/css': 'p { color: navy } /* dawn\n', 'application/xml': '<a>dawn</a><!-- open\n', 'text/xml': '<a><![CDATA[ dawn\n',
  'application/xhtml+xml': '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>dawn</p></body></html><!-- open\n', 'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg"><desc><![CDATA[ dawn\n', 'text/html': page('<!-- open\n'), 'text/markdown': '```\ndawn\n',
};
w_('T14-060', 'Every listed syntax with its ending left open, whether or not the writer can parse it', async (t) => {
  for (const [m, text] of Object.entries(open)) await wontWrite(t, m, of(m, text));
});
w_('T7-028', 'JSON whose root is an array, or already has the member', async (t) => {
  await wontWrite(t, 'an array', of('application/json', '[{"harbor":"dawn"}]'));
  await wontWrite(t, 'a string', of('application/json', '"dawn"'));
  await wontWrite(t, 'a root originalLog', of('application/json', '{"originalLog":[],"a":1}'));
  await wontWrite(t, 'a root originalLog spelled with escapes', of('application/json', '{"a":1,"original\\u004cog":5}'));
  await writes(t, 'a nested originalLog', of('application/json', '{"a":{"originalLog":[]}}'));
  await writes(t, 'an empty object with spaces', of('application/json', '{ \n}\n'));
});
w_('T7-029', 'A draft, another version, or a checkpoint that is not accepted', async (t) => {
  const p = of('text/plain');
  const { proof, ...draft } = clone(p.entries.at(-1));
  await wontWrite(t, 'an unsigned last entry', { ...p, entries: [p.entries[0], draft] });
  await wontWrite(t, 'bytes of another version', p, utf8('version 1'));
  await wontWrite(t, 'no entries', { ...p, entries: [] });
  await wontWrite(t, 'a media type with no carrier', of('text/csv', 'a,b\n'));
  // The same Original anchored, then an edit that never reached Bitcoin.
  const a = anchored(); a.world.edit('only here');
  const got = await attempt(() => t.adapter.writeCarried(utf8('only here'), a.world.entries, { disclosed: true, evidence: a.chain.evidence(a.world, { logs: [a.world.entries] }) }));
  t.ok(!!got.refused, 'an entry not accepted on the anchor: the writer wrote the file, expected a refusal');
});
w_('T7-013', 'A writer asked to carry a preview', async (t) => {
  // Only an anchored Original has a signed preview (P9.30).
  const png = sample('image/png'); const preview = Uint8Array.from(Buffer.from('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=', 'base64'));
  const a = anchored({ world: { bytes: png, mediaType: 'image/png' }, body: 'preview', preview: descriptor(preview, 'image/webp'), publish: { body: preview, contentType: 'image/webp' } });
  await wontWrite(t, 'the preview', { entries: a.world.entries, version: preview });
  const got = await attempt(() => t.adapter.writeCarried(png, a.world.entries, { disclosed: true, evidence: a.chain.evidence(a.world) }));
  t.ok(!!got.bytes, `the version itself: the writer refused (${got.refused})`);
});
w_('T7-030', 'What a writer tells the user first', async (t) => {
  const p = of('text/plain'), j = of('application/json');
  await wontWrite(t, 'writing before the user was told', p, p.version, { disclosed: false });
  const said = await t.adapter.carriedDisclosure(p.entries), json = await t.adapter.carriedDisclosure(j.entries);
  t.ok(said.includes(p.author.did), 'the disclosure does not name the signer DID'); t.ok(said.includes('Harbor at dawn'), 'the disclosure does not name the earlier names');
  t.ok(/originalLog|member/i.test(json) && !/originalLog/i.test(said), 'a JSON carrier: the disclosure does not say the data gains a member');
}, ['writeCarried', 'readCarried', 'carriedDisclosure']);
w_('T7-032', 'A carrier added, then removed', async (t) => {
  for (const m of ['image/png', 'text/markdown', 'application/json']) {
    const p = of(m); const before = jcs(p.entries); const bytes = await writes(t, m, p);
    t.equal(jcs(p.entries), before, `${m}: the entries after writing`);
    if (bytes) { const r = await t.adapter.readCarried(bytes, {}); t.ok(digest(r.version ?? new Uint8Array()) === digest(p.version), `${m}: the version changed`); t.equal(r.report?.entries?.length, p.entries.length, `${m}: entries in the file`); }
  }
});
w_('T7-038', 'A carried file made from an accepted inscription with its full version', async (t) => {
  const a = anchored({ body: 'full' });
  const p = { author: a.author, entries: a.world.entries, version: utf8('version 1') };
  const got = await attempt(() => t.adapter.writeCarried(p.version, p.entries, { disclosed: true, evidence: a.chain.evidence(a.world) }));
  if (t.ok(!!got.bytes, `the writer refused (${got.refused})`)) { const r = await t.adapter.readCarried(got.bytes, {}); t.ok(digest(r.version ?? new Uint8Array()) === digest(p.version), 'the version is not the inscribed body'); }
});
