// Section 9: what an inscription shows (P9.17, P9.30).
import { row, start, noAnchor, anchors, anchored, later, webvh, World, Chain, freshSat, utf8, descriptor, digest, refuses, publication, evidence, btcoDid } from './_kit.mjs';

const text = utf8('a preview'); const preview = descriptor(text);
const image = Uint8Array.from({ length: 64 }, (_, i) => i); const png = { bytes: image, mediaType: 'image/png' };
const webp = (n = 40, fill = 1) => { const b = new Uint8Array(n).fill(fill); return { bytes: b, d: descriptor(b, 'image/webp') }; };
/** Anchoring options for a preview with these bytes. */
const shown = (bytes, d, rest = {}) => ({ body: 'preview', preview: d, before: (w) => w.resources.set(digest(bytes), bytes), ...rest });

row('T9-051', 'metadata and body of exactly 350,000 bytes', async (t) => { await anchors(t, '350,000', sized(350_000)); });
row('T9-052', 'metadata and body over 350,000 bytes', async (t) => { await noAnchor(t, '350,001', sized(350_001)); });
/** An anchored Original whose one inscription holds `total` bytes of metadata and body. */
function sized(total) {
  return () => {
    const author = webvh(); const chain = new Chain(); const sat = freshSat(); let bytes = new Uint8Array(300_000).fill(97);
    for (let i = 0; i < 4; i++) {
      const world = new World(author, { bytes }); world.anchorEntry(sat, { body: 'full' }); let size = 0;
      const envs = publication(world, world.entries, { metadata: (m) => m }); size = measure(envs[0]) + bytes.length;
      if (size === total) { chain.inscribe(sat, envs); return { author, chain, world, sat }; }
      bytes = new Uint8Array(bytes.length + total - size).fill(97);
    }
    throw new Error('the size did not settle');
  };
}
/** Metadata bytes in an envelope: every tag-5 push. */
function measure(env) { let i = 2, n = 0; const read = () => { const op = env[i++]; let len = op; if (op === 0x4c) len = env[i++]; else if (op === 0x4d) { len = env[i] | (env[i + 1] << 8); i += 2; } const d = env.subarray(i, i + len); i += len; return d; }; read(); while (env[i] !== 0x68 && env[i] !== 0x00) { const tag = read(); const v = read(); if (tag[0] === 5) n += v.length; } return n; }

row('T9-066', 'body and preview that do not agree', async (t) => {
  const anchor = (change) => (w) => w.entry((s) => { s.asset.aliases.push(btcoDid(freshSat())); change(s.asset); });
  await refuses(t, 'no body', anchor(() => {}), { rules: ['P9.30', 'P14.5'] }); await refuses(t, 'body preview, no preview', anchor((a) => { a.body = 'preview'; }), { rules: ['P9.30', 'P14.5'] });
  for (const b of ['full', 'none']) await refuses(t, `a preview with body ${b}`, anchor((a) => { a.body = b; a.preview = preview; }), { rules: ['P9.30', 'P14.5'] });
});
row('T9-067', '`body` before any did:btco alias', (t) => refuses(t, 'body none', (w) => w.entry((s) => { s.asset.name = 'x'; s.asset.body = 'none'; }), { rules: ['P9.30', 'P14.5'] }));
row('T9-098', '`preview` before any did:btco alias', async (t) => { await refuses(t, 'unanchored', (w) => w.entry((s) => { s.asset.name = 'x'; s.asset.preview = preview; }), { rules: ['P9.30', 'P14.5'] }); await noAnchor(t, 'before the anchoring entry', { before: (w) => w.entry((s) => { s.asset.name = 'x'; s.asset.preview = preview; }), entry: { change: (s) => { delete s.asset.preview; } } }); });
row('T9-068', 'a body the entry does not sign', async (t) => {
  await noAnchor(t, 'none, with a body', { body: 'none', publish: { body: utf8('x'), contentType: 'text/plain' } }); await noAnchor(t, 'full, with no body', { body: 'full', publish: { body: null } }); await noAnchor(t, 'full, with other bytes as its body', { body: 'full', publish: { body: text, contentType: 'text/plain' } });
});
row('T9-081', 'a full body of other bytes', async (t) => { await noAnchor(t, 'other digest', { body: 'full', publish: { body: utf8('version X'), contentType: 'text/plain' } }); await noAnchor(t, 'other size', { body: 'full', publish: { body: utf8('version 1 '), contentType: 'text/plain' } }); });
row('T9-082', 'the content type', async (t) => { await noAnchor(t, 'another type', { body: 'full', publish: { body: utf8('version 1'), contentType: 'text/html' } }); await noAnchor(t, 'a content type and no body', { body: 'none', publish: { body: null, contentType: 'text/plain' } }); await noAnchor(t, 'a content encoding', { body: 'full', publish: { envelope: { extra: [[9, utf8('br')]] } } }); });
row('T9-087', 'the full version', (t) => anchors(t, 'full', { body: 'full' })); row('T9-088', 'no body', async (t) => { const { r } = await anchors(t, 'none', { body: 'none' }); t.ok(r.diagnostics.some((d) => d.code === 'resource-missing'), 'the version is not listed as missing'); });
row('T9-086', 'a preview as the body', async (t) => { const { r } = await anchors(t, 'preview', shown(text, preview)); t.axes(r, { availability: ['partial', 'none'] }); t.ok(r.diagnostics.some((d) => d.code === 'resource-missing'), 'the version is not listed as missing'); });
row('T9-100', 'the anchoring entry names a preview, its parent none', (t) => anchors(t, 'first preview', shown(text, preview)));
row('T9-094', 'any preview type for a version that is not an image', async (t) => { for (const type of ['text/plain', 'image/png', 'application/json']) await anchors(t, type, shown(text, descriptor(text, type))); });
row('T9-093', 'a preview that is not WebP for an image version', async (t) => {
  await anchors(t, 'image/webp', shown(webp().bytes, webp().d, { world: png }));
  for (const [v, p] of [['image/png', 'image/png'], ['image/svg+xml', 'image/svg+xml'], ['Image/png', 'image/png'], ['image/png', 'text/plain']]) await noAnchor(t, `${v} shown as ${p}`, shown(text, descriptor(text, p), { world: { bytes: image, mediaType: v } }));
});
row('T9-095', 'a preview of 0 bytes', (t) => noAnchor(t, 'empty', shown(new Uint8Array(0), descriptor(new Uint8Array(0)))));
row('T9-096', 'previews of 8,192 and 8,193 bytes', async (t) => { for (const [n, ok] of [[8192, true], [8193, false]]) { const b = new Uint8Array(n).fill(98); await (ok ? anchors : noAnchor)(t, `${n} bytes`, shown(b, descriptor(b))); } });
row('T9-097', 'a body that is not the named preview', async (t) => {
  for (const [what, publish] of [['other bytes', { body: utf8('B preview'), contentType: 'text/plain' }], ['another type', { body: text, contentType: 'text/html' }], ['the full version', { body: utf8('version 1'), contentType: 'text/plain' }], ['no body', { body: null, contentType: null }]]) { await noAnchor(t, what, shown(text, preview, { publish })); await later(t, `${what}, later`, (a) => a.world.rename('x'), 'rejected', { options: shown(text, preview), publish }); }
});
const edit = (change) => (a) => a.world.entry((s) => change(s, a.world));
row('T9-084', 'a new name, the parent naming a preview', async (t) => { for (const [what, change] of [['the same preview', () => {}], ['the full version', (s) => { delete s.asset.preview; s.asset.body = 'full'; }], ['no body', (s) => { delete s.asset.preview; s.asset.body = 'none'; }]]) await later(t, what, edit((s) => { s.asset.name = 'x'; change(s); }), 'accepted', { options: shown(text, preview) }); });
row('T9-085', 'a new name, the parent naming no preview', async (t) => { for (const body of ['full', 'none']) await later(t, body, edit((s) => { s.asset.name = 'x'; s.asset.body = body; }), 'accepted'); });
row('T9-101', 'a new version with its own preview', async (t) => { const p2 = utf8('second preview'); await later(t, 'new preview', (a) => { a.world.resources.set(digest(p2), p2); return a.world.entry((s) => { a.world.version(s, 'v2'); s.asset.preview = descriptor(p2); s.asset.body = 'preview'; }); }, 'accepted', { options: shown(text, preview) }); });
row('T9-102', 'a new version with a byte-identical preview', (t) => later(t, 'the same preview', edit((s, w) => { w.version(s, 'v2'); }), 'accepted', { options: shown(text, preview) }));
row('T9-103', 'a preview changed or added with no new version', async (t) => { const p2 = utf8('second preview'); const change = (a) => { a.world.resources.set(digest(p2), p2); return a.world.entry((s) => { s.asset.name = 'x'; s.asset.preview = descriptor(p2); s.asset.body = 'preview'; }); }; await later(t, 'changed', change, 'rejected', { options: shown(text, preview) }); await later(t, 'added', change, 'rejected'); });
row('T9-099', 'an entry with a preview, never inscribed', async (t) => { const a = anchored(shown(text, preview)); const e = a.world.entry((s) => a.world.version(s, 'v2')); const r = await t.report(a.chain.evidence(a.world, { logs: [a.world.entries] })); t.status(r, e, 'ignored'); t.axes(r, { state: 'current' }); });
row('T9-104', 'an empty version with an empty body', (t) => anchors(t, 'empty body', { world: { bytes: new Uint8Array(0) }, body: 'full' }));
row('T9-134', 'only the media type changes, the parent naming a preview', async (t) => {
  const p2 = utf8('second preview'); const turn = (s) => { const d = s.asset.resource.digest; s.asset.resource.mediaType = 'text/markdown'; s.transitions = [{ from: d, to: d }]; };
  await later(t, 'the same preview', edit(turn), 'accepted', { options: shown(text, preview) }); await later(t, 'none', edit((s) => { turn(s); delete s.asset.preview; s.asset.body = 'none'; }), 'accepted', { options: shown(text, preview) });
  await later(t, 'another', (a) => { a.world.resources.set(digest(p2), p2); return a.world.entry((s) => { turn(s); s.asset.preview = descriptor(p2); }); }, 'accepted', { options: shown(text, preview) });
});
