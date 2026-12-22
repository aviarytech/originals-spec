// Section 9: which publication is the anchor, and what its evidence supports.
import { row, forked, start, evidence, noAnchor, anchors, anchored, later, webvh, vh, World, Chain, BtcoSigner, grant, freshKey, freshSat, clone, utf8, jcs, digest, input, btcoDid, descriptor, publication, rawEnvelope, encode, hash64, refuses, accepts, refusesGenesis, Signer, OBTAINED } from './_kit.mjs';
import { sameResult } from '../lib/harness.mjs';
import { optionsByBtco } from './05-btco.mjs';

const check = (t, r, name, expected, what) => { if (t.adapter[name]) t.ok(t.adapter[name](r) === expected, `${what}: the ${name} ${expected ? 'fails' : 'passes'}`); };
/** Two anchoring entries for one Original, X on the first sat and Y on the second, from the same genesis. */
const twoSats = ({ author = webvh(), chain = new Chain(), yBy, xFirst = false } = {}) => {
  const world = new World(author); const [g] = world.entries; const [x, y] = [freshSat(), freshSat()];
  const ex = world.anchorEntry(x, { push: false }); if (yBy) yBy(world, author, chain); const ey = world.anchorEntry(y, { parent: g, push: false });
  const pub = (sat, e) => chain.publish(world, sat, [g, e])[0];
  const ids = xFirst ? { x: pub(x, ex) } : { y: pub(y, ey) }; if (xFirst) ids.y = pub(y, ey); else ids.x = pub(x, ex);
  world.entries.push(ex); return { author, chain, world, x, y, ex, ey, ids };
};

row('T9-001', 'a claimed old time proves nothing', async (t) => {
  const { author, world: w } = start(); author.replaceKey(); const r = await t.report(evidence(w)); t.equal(t.label(r, w.head)?.ordering, 'claimed', 'ordering'); t.axes(r, { authority: 'historical' });
});
row('T9-002', 'the author’s history is missing', async (t) => {
  const a = anchored(); const r = await t.report(a.chain.evidence(a.world, { histories: [] })); t.axes(r, { identity: 'incomplete', outcome: 'incomplete' });
  const e = webvh(); await later(t, 'after the anchor', (b) => b.world.rename('x', { by: e, editor: true }), 'unverifiable', { options: { before: (w) => w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }) } });
});
row('T9-004', 'the sat moves to a new holder', async (t) => {
  const a = anchored(); const one = await t.report(a.chain.evidence(a.world)); a.chain.holders.set(a.sat, { address: 'bcrt1qsomeoneelse', outpoint: `${'cd'.repeat(32)}:0` });
  const two = await t.report(a.chain.evidence(a.world)); t.equal(two.bitcoin?.holder?.address, 'bcrt1qsomeoneelse', 'holder'); t.equal(two.signers.filter((s) => s.role === 'author').map((s) => s.did), one.signers.filter((s) => s.role === 'author').map((s) => s.did), 'author'); t.equal(two.checkpoint, one.checkpoint, 'checkpoint');
});
row('T9-005', 'an author entry never inscribed', async (t) => { const a = anchored(); const e = a.world.rename('x'); const r = await t.report(a.chain.evidence(a.world, { logs: [a.world.entries] })); t.status(r, e, 'ignored'); t.axes(r, { state: 'current', outcome: 'verified' }); t.equal(r.checkpoint, a.world.entries[1].versionId, 'checkpoint'); });
row('T9-006', 'an inscription by neither the author nor a granted editor', (t) => later(t, 'a stranger', (a) => { const s = webvh(); return { entry: a.world.rename('x', { by: s, editor: true }), signers: [s] }; }, 'rejected'));
row('T9-007', 'the holder inscribes an author’s entry', async (t) => { await later(t, 'who inscribes does not matter', (a) => { a.chain.holders.set(a.sat, { address: 'bcrt1qholder', outpoint: `${'ef'.repeat(32)}:0` }); return a.world.rename('x'); }, 'accepted'); });
row('T9-008', 'an entry after anchoring changes the did:btco alias', async (t) => {
  await later(t, 'removed', (a) => a.world.entry((s) => { s.asset.aliases = []; delete s.asset.body; }), 'rejected');
  await later(t, 'changed', (a) => a.world.entry((s) => { s.asset.aliases = [btcoDid(freshSat())]; }), 'rejected');
  await later(t, 'another added', (a) => a.world.entry((s) => { s.asset.aliases.push(btcoDid(freshSat())); }), 'rejected');
});
row('T9-009', 'a newer inscription that does not extend the head', (t) => later(t, 'extends genesis', (a) => a.world.rename('x', { parent: a.world.entries[0] }), 'ignored'));
row('T9-010', 'the same evidence on a different sat', async (t) => {
  const a = anchored(); const other = freshSat(); a.chain.publish(a.world, other, a.world.entries); const r = await t.report(a.chain.evidence(a.world));
  t.axes(r, { bitcoin: 'anchored', outcome: 'verified' }); t.equal(r.bitcoin?.sat, btcoDid(a.sat), 'sat'); t.equal(r.bitcoin?.holder?.address, a.chain.holder(a.sat).address, 'holder'); t.equal(r.bitcoin?.conflictingAnchors?.length, 0, 'conflicting anchors');
});
row('T9-011', 'anchoring from the local or web layer', async (t) => {
  for (const web of [false, true]) {
    const { r, world } = await anchors(t, web ? 'web' : 'local', { before: (w) => { w.edit('two'); if (web) w.entry((s) => s.asset.aliases.push(webvh().did)); } });
    for (const e of world.entries.slice(0, -1)) t.equal(t.label(r, e)?.ordering, 'existed-by-block', 'ordering before the anchor'); t.equal(t.label(r, world.head)?.ordering, 'chain-ordered', 'ordering of the anchor'); t.equal(r.bitcoin?.holder?.uniqueness, { status: 'provisional' }.status, 'uniqueness');
  }
});
const alias = (did) => (s) => { s.asset.aliases.unshift(did); };
row('T9-012', 'a did:webvh alias added after anchoring', (t) => later(t, 'added', (a) => a.world.entry(alias(webvh().did)), 'rejected'));
row('T3-009', 'the did:webvh alias moves to another host', async (t) => {
  const w1 = webvh(); const moved = `did:webvh:${w1.scid}:moved.example.com`;
  await accepts(t, 'unanchored', (w) => { w.entry(alias(w1.did)); return w.entry((s) => { s.asset.aliases = [moved]; }); });
  await later(t, 'anchored', (a) => a.world.entry((s) => { s.asset.aliases[0] = moved; }), 'rejected', { options: { before: (w) => w.entry(alias(w1.did)) } });
});
row('T9-046', 'a did:webvh alias replaced after anchoring', (t) => later(t, 'replaced', (a) => a.world.entry((s) => { s.asset.aliases[0] = webvh().did; }), 'rejected', { options: { before: (w) => w.entry(alias(webvh().did)) } }));
row('T9-050', 'a did:webvh alias removed, then added again', async (t) => {
  const did = webvh().did; const a = anchored({ before: (w) => w.entry(alias(did)) });
  const off = a.world.entry((s) => { s.asset.aliases.shift(); }); a.chain.publish(a.world, a.sat, [off]); const on = a.world.entry(alias(did)); a.chain.publish(a.world, a.sat, [on]);
  const r = await t.report(a.chain.evidence(a.world)); t.status(r, off, 'accepted', 'the removal'); t.status(r, on, 'rejected', 'adding it again');
});
row('T9-013', 'two valid anchors on different sats', async (t) => {
  const c = twoSats({ xFirst: true }); const r = await t.report(c.chain.evidence(c.world)); t.axes(r, { bitcoin: 'anchored' }); t.equal(r.bitcoin?.sat, btcoDid(c.x), 'the first in chain order is the anchor'); t.equal(r.checkpoint, c.ex.versionId, 'checkpoint'); t.equal(r.bitcoin?.conflictingAnchors?.length, 1, 'conflicting anchors'); t.status(r, c.ey, 'conflicting', 'the other anchoring entry');
});
row('T9-037', 'the earlier of two anchors, whatever a smaller evidence set gave', async (t) => {
  const c = twoSats(); const small = await t.report(c.chain.evidence(c.world, { sats: [c.x] })); t.equal(small.bitcoin?.sat, btcoDid(c.x), 'with X alone'); const r = await t.report(c.chain.evidence(c.world)); t.equal(r.bitcoin?.sat, btcoDid(c.y), 'with both'); t.equal(r.bitcoin?.conflictingAnchors?.length, 1, 'conflicting anchors');
});
row('T9-014', 'an anchoring entry on a sat it does not name', (t) => noAnchor(t, 'the wrong sat', () => { const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); world.anchorEntry(freshSat()); chain.publish(world, sat, world.entries); return { author, chain, world, sat }; }));
row('T9-027', 'an entry on a sat its state does not list', async (t) => noAnchor(t, 'no did:btco alias', () => { const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); world.edit('two'); chain.publish(world, sat, world.entries, { body: null }); return { author, chain, world, sat }; }));
row('T9-044', 'an inscription the index places on another sat', (t) => noAnchor(t, 'one sat over', () => { const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); world.anchorEntry(sat); chain.publish(world, sat + 1, world.entries); return { author, chain, world, sat }; }));
row('T9-015', 'a publication earlier in chain order than the one it extends', async (t) => {
  const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); world.anchorEntry(sat); const e = world.rename('x');
  chain.publish(world, sat, [e], {}, { height: 210 }); chain.publish(world, sat, world.entries.slice(0, 2), {}, { height: 211 });
  const r = await t.report(chain.evidence(world)); t.ok(t.label(r, e)?.status !== 'accepted', 'accepted out of chain order'); t.equal(r.checkpoint, world.entries[1].versionId, 'checkpoint');
});
row('T9-017', 'a key removed after its entry was accepted', async (t) => { for (const options of [{}, optionsByBtco()]) { const a = anchored(options); a.author.replaceKey(); const r = await t.report(a.chain.evidence(a.world)); t.axes(r, { bitcoin: 'anchored', state: 'current', outcome: 'verified' }, a.author.method); t.status(r, a.world.head, 'accepted'); } });
row('T9-018', 'the author deactivated after anchoring', async (t) => {
  for (const options of [{}, optionsByBtco()]) { const a = anchored(options); a.author.deactivate(); t.axes(await t.report(a.chain.evidence(a.world)), { state: 'current', outcome: 'verified' }, a.author.method); }
  await later(t, 'did:btco', (a) => { const e = a.world.rename('x'); a.author.deactivate(); return e; }, 'rejected', { options: optionsByBtco() });
  await later(t, 'did:webvh', (a) => { const e = a.world.rename('x'); a.author.deactivate(); return e; }, 'accepted');
});
const beyond = (author) => { const full = author.replaceKey(); return full; };
row('T9-019', 'a version number past the end of the signer’s log', async (t) => {
  const author = webvh(); author.replaceKey(); const short = { did: author.did, log: author.log(1) }; const a = anchored({ author });
  const r = await t.report(a.chain.evidence(a.world, { histories: [short] })); t.axes(r, { identity: 'incomplete', outcome: 'incomplete' }); t.ok(r.diagnostics.some((d) => d.code === 'signer-version-missing'), 'no signer-version-missing');
  const { r: r2 } = await later(t, 'after the anchor', (b) => { b.author.replaceKey(); return { entry: b.world.rename('x'), evidence: { histories: [{ did: b.author.did, log: b.author.log(1) }] } }; }, 'unverifiable'); t.ok(r2.diagnostics.some((d) => d.code === 'signer-version-missing'), 'no signer-version-missing after the anchor');
});
row('T9-141', 'a truncated signer log', async (t) => {
  const author = webvh(); author.replaceKey(); const a = anchored({ author }); const r = await t.report(a.chain.evidence(a.world, { histories: [{ did: author.did, log: author.log(1) }] }));
  t.axes(r, { identity: 'incomplete', outcome: 'incomplete', bitcoin: 'undetermined' }); t.diagnostic(r, 'signer-version-missing'); for (const e of a.world.entries) t.status(r, e, 'unchecked');
});
row('T9-021', 'a removal the signer’s log dates before an accepted inscription', async (t) => { const author = webvh(); const a = anchored({ author }); author.replaceKey(); const r = await t.report(a.chain.evidence(a.world)); t.axes(r, { state: 'current', outcome: 'verified' }); t.status(r, a.world.head, 'accepted'); });
row('T9-022', 'a witness parameter', async (t) => { await refuses(t, 'a witness', (w) => w.rename('x', { parameters: { witness: { threshold: 1, witnesses: [{ id: 'did:key:z6Mk' }] } } }), { rules: ['P9.9', 'P9.8', 'P14.1'] }); });
row('T9-023', 'anchoring on the author DID’s own sat', (t) => noAnchor(t, 'the author’s sat', () => { const o = optionsByBtco(); const world = new World(o.author); world.anchorEntry(o.author.sat); o.chain.publish(world, o.author.sat, world.entries); return { ...o, world, sat: o.author.sat }; }));
row('T9-024', 'the author’s host is gone, a retained log is held', (t) => anchors(t, 'a retained log', {}, { evidence: {} , axes: { identity: 'complete' } }));
row('T9-025', 'a compact delta', async (t) => {
  const a = anchored(); const e = a.world.rename('x'); a.chain.inscribe(a.sat, [rawEnvelope({ metaprotocol: 'og', metadata: encode({ entries: [{ versionId: e.versionId, delta: { name: 'x' } }] }) })]);
  const r = await t.report(a.chain.evidence(a.world)); t.ok(t.label(r, e)?.status !== 'accepted', 'accepted'); t.equal(r.checkpoint, a.world.entries[1].versionId, 'checkpoint'); t.axes(r, { state: 'current' });
});
row('T9-028', 'an inscription without the og metaprotocol', async (t) => { const a = anchored(); const e = a.world.rename('x'); a.chain.inscribe(a.sat, [rawEnvelope({ metadata: encode({ entries: [e] }) })]); const r = await t.report(a.chain.evidence(a.world)); t.ok(!['accepted', 'rejected'].includes(t.label(r, e)?.status), 'read as an Originals inscription'); t.axes(r, { state: 'current', outcome: 'verified' }); });
row('T9-029', 'a later publication of two entries', async (t) => { const a = anchored(); const [x, y] = [a.world.rename('x'), a.world.rename('y')]; a.chain.publish(a.world, a.sat, [x, y]); const r = await t.report(a.chain.evidence(a.world)); t.status(r, x, 'rejected'); t.equal(r.checkpoint, a.world.entries[1].versionId, 'checkpoint'); t.axes(r, { state: 'current' }); });
row('T9-030', 'exactly the evidence P9.18 names', (t) => anchors(t, 'no log, no bytes', { before: (w) => w.edit('two') }, { evidence: { logs: [], resources: [] } }));
row('T9-031', 'a copy of the log that differs', async (t) => { const a = anchored(); const forged = clone(a.world.entries); forged[1].state.asset.name = 'forged'; const r = await t.report(a.chain.evidence(a.world, { logs: [forged] })); t.axes(r, { state: 'current', bitcoin: 'anchored', outcome: 'verified' }); t.equal(r.checkpoint, a.world.head.versionId, 'checkpoint'); });
row('T9-032', 'the anchoring sat not read in full', async (t) => { const a = anchored(); const r = await t.report(a.chain.evidence(a.world, { reads: { [a.sat]: { complete: false } }, logs: [a.world.entries] })); t.axes(r, { bitcoin: 'missing-evidence', outcome: 'incomplete' }); t.diagnostic(r, 'anchoring-sat-not-read', { kind: 'sat', id: btcoDid(a.sat) }, 'P9.17'); });
row('T9-034', 'a reorganization removes an accepted inscription', async (t) => {
  const a = anchored(); const e = a.world.rename('x'); const [id] = a.chain.publish(a.world, a.sat, [e]); t.status(await t.report(a.chain.evidence(a.world)), e, 'accepted'); const r = await t.report(a.chain.evidence(a.world, { reads: { [a.sat]: { omit: [id] } } })); t.equal(r.checkpoint, a.world.entries[1].versionId, 'checkpoint'); t.axes(r, { state: 'current', outcome: 'verified' });
});
row('T9-035', 'the current version read from the inscription body', async (t) => { const { r } = await anchors(t, 'body full', { body: 'full' }, { evidence: { resources: [] } }); t.axes(r, { availability: 'complete' }); });
row('T9-036', 'a key a later version removed before the inscription', async (t) => {
  for (const [o, status] of [[optionsByBtco(), 'rejected'], [{}, 'accepted']]) await later(t, status, (a) => { const e = a.world.rename('x'); a.author.replaceKey(); return e; }, status, { options: o });
});
row('T9-042', 'an anchoring publication that is not one whole log', async (t) => {
  const make = (pick) => () => { const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); world.edit('two'); world.anchorEntry(sat); chain.publish(world, sat, pick(world.entries), { body: null }); return { author, chain, world, sat }; };
  await noAnchor(t, 'no genesis', make((e) => e.slice(1))); await noAnchor(t, 'a gap', make((e) => [e[0], e[2]])); await noAnchor(t, 'a changed entry', make((e) => { const c = clone(e); c[1].state.asset.name = 'x'; return c; }));
});
row('T9-043', 'an anchoring publication whose last entry does not anchor there', async (t) => {
  await noAnchor(t, 'an entry after the anchoring entry', () => { const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); world.anchorEntry(sat); world.rename('after'); chain.publish(world, sat, world.entries); return { author, chain, world, sat }; });
});
const otherNetwork = (world, change = {}) => () => { const author = webvh(); const chain = new Chain({ network: 'signet' }); const w = new World(author, world); const sat = freshSat(); w.entry((s) => { s.asset.aliases.push(btcoDid(sat, 'regtest')); s.asset.body = 'none'; }); chain.publish(w, sat, w.entries); return { author, chain, world: w, sat }; };
row('T9-045', 'inscriptions read on another network', async (t) => { const a = otherNetwork({ network: 'regtest' })(); const r = await t.report(a.chain.evidence(a.world)); t.ok(r.axes.bitcoin !== 'anchored', 'anchored on another network'); t.ok(!r.bitcoin, 'a holder is reported'); });
row('T9-055', 'the Original read on another network', async (t) => { const a = otherNetwork({ network: 'regtest' })(); const r = await t.report(a.chain.evidence(a.world)); t.ok(!r.entries.some((e) => e.status === 'accepted' && e.ordering !== 'claimed'), 'entries ordered by another network'); t.ok(r.axes.bitcoin !== 'anchored', 'anchored'); });
row('T9-054', 'an alias on another network than genesis names', async (t) => { await refuses(t, 'signet alias, regtest Original', (w) => w.entry((s) => { s.asset.aliases.push(btcoDid(freshSat(), 'signet')); s.asset.body = 'none'; }), { rules: ['P9.10', 'P9.34'] }); });
row('T9-053', 'no network, or a changed one', async (t) => { await refusesGenesis(t, 'no network', { asset: { network: undefined } }); await refusesGenesis(t, 'an unknown network', { asset: { network: 'liquid' } }); await refuses(t, 'a changed network', (w) => w.entry((s) => { s.asset.network = 'signet'; }), { rules: ['P9.34', 'P14.5'] }); });
row('T9-047', 'an earlier entry under a key removed before the publication', (t) => anchors(t, 'webvh', () => { const author = webvh(); const chain = new Chain(); const world = new World(author); author.replaceKey(); const sat = freshSat(); world.anchorEntry(sat); chain.publish(world, sat, world.entries); return { author, chain, world, sat }; }));
row('T9-048', 'a malformed did:btco alias', async (t) => {
  for (const did of ['did:btco:main:5000000000', 'did:btco:reg:+5000000000', 'did:btco:reg:05000000000', 'did:btco:reg:2099999997690000', 'did:btco:reg:-1', 'did:btco:reg:5000000000/0', 'did:btco:reg:abc']) await refuses(t, did, (w) => w.entry((s) => { s.asset.aliases.push(did); s.asset.body = 'none'; }), { rules: ['P9.10', 'P14.5'] });
  const { world: w } = start(); const e = w.entry((s) => { s.asset.aliases.push('did:btco:reg:2099999997689999'); s.asset.body = 'none'; }); const r = await t.report(evidence(w)); t.ok(t.label(r, e)?.status !== 'rejected', 'the last sat is refused');
});
/** A second read of `sat` at the same tip, as from another index. */
const disagree = (a, sat, change) => { const tip = a.chain.tip(); return a.chain.evidence(a.world, { tip, extra: [input('sat-read', `index-2/${sat}.json`, utf8(JSON.stringify(a.chain.read(sat, tip, { change }))))] }); };
row('T9-049', 'two indexes disagree where an inscription is', async (t) => { const a = anchored(); const r = await t.report(disagree(a, a.sat, (r) => ({ ...r, inscriptions: [] }))); t.axes(r, { bitcoin: 'missing-evidence', outcome: 'incomplete' }); t.diagnostic(r, 'anchoring-sat-not-read', { kind: 'sat', id: btcoDid(a.sat) }, 'P9.10'); });
row('T9-064', 'two indexes list different inscriptions', async (t) => {
  const a = anchored(); const e = a.world.rename('x'); a.chain.publish(a.world, a.sat, [e]); const r = await t.report(disagree(a, a.sat, (r) => ({ ...r, inscriptions: r.inscriptions.slice(0, 1) }))); t.axes(r, { bitcoin: 'missing-evidence' });
  const b = anchored(optionsByBtco()); const r2 = await t.report(disagree(b, b.author.sat, (r) => ({ ...r, inscriptions: [] }))); t.axes(r2, { identity: 'incomplete' }, 'a signer’s sat');
});
row('T9-065', 'a holder read at another tip', async (t) => { const a = anchored(); const tip = a.chain.tip(); const old = { height: tip.height - 3, hash: hash64('older') }; const r = await t.report(a.chain.evidence(a.world, { tip, reads: { [a.sat]: { change: (r) => ({ ...r, tip: old }) } } })); t.ok(!r.bitcoin, 'a holder is reported from another tip'); t.ok(r.axes.bitcoin !== 'anchored', 'anchored'); });
row('T9-056', 'a second Original on a sat already taken', async (t) => {
  const a = anchored(); const w2 = new World(a.author); w2.anchorEntry(a.sat); a.chain.publish(w2, a.sat, w2.entries); const r = await t.report(a.chain.evidence(w2)); t.ok(!r.bitcoin, 'the second Original has a holder'); t.ok(t.label(r, w2.head)?.status !== 'accepted', 'the second anchoring entry was accepted'); t.axes(await t.report(a.chain.evidence(a.world)), { bitcoin: 'anchored', outcome: 'verified' }, 'the first Original');
});
row('T9-057', 'a sat whose earlier anchoring publication is invalid', async (t) => {
  const author = webvh(); const chain = new Chain(); const sat = freshSat(); const bad = new World(author); bad.anchorEntry(sat, { signWith: freshKey() }); chain.publish(bad, sat, bad.entries); const world = new World(author); world.anchorEntry(sat); chain.publish(world, sat, world.entries); await anchors(t, 'after an invalid one', () => ({ author, chain, world, sat }));
});
const parts = (n, { between } = {}) => () => { const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); while (world.entries.length < n - 1) world.rename(`p${world.entries.length}`); world.anchorEntry(sat); const envs = publication(world, world.entries, { split: Array(n).fill(1) }); const ids = []; envs.forEach((e, i) => { ids.push(...chain.inscribe(sat, [e])); between?.(i, { chain, sat, author, world }); }); return { author, chain, world, sat, ids }; };
row('T9-058', 'three parts with an unrelated inscription between', async (t) => { const { r, chain, sat, ids, world } = await anchors(t, 'three parts', parts(3, { between: (i, { chain, sat }) => { if (i === 0) chain.inscribe(sat, [rawEnvelope({ contentType: 'text/plain', body: utf8('unrelated') })]); } })); t.equal(t.label(r, world.head)?.block, chain.sats.get(sat).find((x) => x.id === ids[2]).height, 'the block of the final part'); });
row('T9-059', 'parts interrupted by another Originals inscription', async (t) => { let other; const { r } = await noAnchor(t, 'interrupted', parts(3, { between: (i, { chain, sat, author }) => { if (i === 1) { other = new World(author); other.anchorEntry(sat); chain.publish(other, sat, other.entries); } } })); });
row('T9-060', 'the final part is not inscribed', async (t) => { const a = parts(3)(); const r = await t.report(a.chain.evidence(a.world, { reads: { [a.sat]: { omit: [a.ids[2]] } } })); t.ok(!r.bitcoin && r.axes.bitcoin !== 'anchored', 'anchored without its final part'); });
row('T9-061', 'a body or content type before the final part', async (t) => {
  for (const [what, extra] of [['a body', { body: utf8('x'), contentType: 'text/plain' }], ['a content type', { contentType: 'text/plain' }]]) await noAnchor(t, what, () => { const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); world.anchorEntry(sat); chain.publish(world, sat, world.entries, { split: [1, 1], envelope: (i, final) => (final ? {} : extra) }); return { author, chain, world, sat }; });
  await noAnchor(t, 'the last entry in an earlier part', () => { const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); world.anchorEntry(sat); chain.publish(world, sat, world.entries, { split: [2, 0] }); return { author, chain, world, sat }; });
});
row('T9-062', '16 and 17 parts', async (t) => { await anchors(t, '16 parts', parts(16)); await noAnchor(t, '17 parts', parts(17)); });
const oneEnvelope = (envelope, rest = {}) => () => { const author = webvh(); const chain = new Chain(); const world = new World(author); const sat = freshSat(); world.anchorEntry(sat); chain.publish(world, sat, world.entries, { envelope, ...rest }); return { author, chain, world, sat }; };
row('T9-063', 'fields P9.31 does not allow', async (t) => { for (const [what, field] of [['pointer', [2, Uint8Array.of(1)]], ['parent', [3, new Uint8Array(32).fill(1)]], ['content encoding', [9, utf8('br')]], ['delegate', [11, new Uint8Array(32).fill(1)]], ['unknown field', [15, utf8('x')]]]) await noAnchor(t, what, oneEnvelope({ extra: [field] })); });
row('T9-105', 'a delegate, with or without a body', async (t) => { const d = [11, new Uint8Array(32).fill(1)]; await noAnchor(t, 'without', oneEnvelope({ extra: [d] })); await noAnchor(t, 'with', () => { const a = webvh(); const chain = new Chain(); const world = new World(a); const sat = freshSat(); world.anchorEntry(sat, { body: 'full' }); chain.publish(world, sat, world.entries, { envelope: { extra: [d] } }); return { author: a, chain, world, sat }; }); });
row('T9-074', 'an index of Originals inscriptions through block N', async (t) => { const a = anchored(); const through = a.chain.height; const r = await t.report({ ...a.chain.evidence(a.world), originalsIndex: { name: 'index.example', through } }); t.equal(r.bitcoin?.holder?.uniqueness, { 'established-through': through }, 'uniqueness'); }, { needs: ['verify', 'originalsIndex'] });
row('T9-075', 'no index of Originals inscriptions', async (t) => { const { r } = await anchors(t, 'anchored', {}); t.equal(r.bitcoin?.holder?.uniqueness, 'provisional', 'uniqueness'); });
row('T9-077', 'an earlier undecidable publication on the same sat', async (t) => {
  const chain = new Chain(); const b = new BtcoSigner(chain); b.inscribe(); const w1 = new World(webvh()); const sat = freshSat(); w1.entry((s) => { s.asset.editors = [grant(b, { name: true })]; }); const base = w1.head; w1.rename('by b', { by: b, editor: true }); w1.anchorEntry(sat); chain.publish(w1, sat, w1.entries);
  const g = w1.entries.slice(0, 2); const e = w1.anchorEntry(sat, { parent: base, push: false }); chain.publish(w1, sat, [...g, e]);
  const r = await t.report(chain.evidence(w1, { reads: { [b.sat]: null } })); t.axes(r, { bitcoin: 'undetermined', outcome: 'incomplete' }); t.ok(!r.bitcoin, 'an anchor is reported');
});
row('T9-078', 'a publication and the one extending it in one block', async (t) => { const a = anchored(); const [x, y] = [a.world.rename('x'), a.world.rename('y')]; const h = a.chain.height + 1; a.chain.publish(a.world, a.sat, [x], {}, { height: h, txIndex: 1 }); a.chain.publish(a.world, a.sat, [y], {}, { height: h, txIndex: 2 }); const r = await t.report(a.chain.evidence(a.world)); t.status(r, x, 'accepted'); t.status(r, y, 'accepted'); t.equal(r.checkpoint, y.versionId, 'checkpoint'); });
row('T9-079', 'the same two in reverse order', async (t) => { const a = anchored(); const [x, y] = [a.world.rename('x'), a.world.rename('y')]; const h = a.chain.height + 1; a.chain.publish(a.world, a.sat, [y], {}, { height: h, txIndex: 1 }); a.chain.publish(a.world, a.sat, [x], {}, { height: h, txIndex: 2 }); const r = await t.report(a.chain.evidence(a.world)); t.status(r, x, 'accepted'); t.ok(t.label(r, y)?.status !== 'accepted', 'the later entry was accepted first'); t.equal(r.checkpoint, x.versionId, 'checkpoint'); });
row('T9-080', 'an old signed entry inscribed much later', (t) => later(t, 'years later', (a) => { const e = a.world.rename('x'); a.chain.height += 100_000; return e; }, 'accepted'));
row('T9-107', 'an editor entry on the anchoring sat', async (t) => { const e = webvh(); await later(t, 'an editor', (a) => ({ entry: a.world.rename('x', { by: e, editor: true }), signers: [e] }), 'accepted', { options: { before: (w) => w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }) } }); });
row('T9-106', 'an editor’s entry beside its revocation', async (t) => {
  for (const editorFirst of [true, false]) { const e = webvh(); const a = anchored({ before: (w) => w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }) }); const h = a.world.head; const x = a.world.rename('x', { by: e, editor: true, parent: h, push: false }); const y = a.world.entry((s) => { delete s.asset.editors; }, { parent: h, push: false }); const [one, two] = editorFirst ? [x, y] : [y, x]; a.chain.publish(a.world, a.sat, [one]); a.chain.publish(a.world, a.sat, [two]); const r = await t.report(a.chain.evidence(a.world, { histories: [a.author, e] })); t.status(r, one, 'accepted', 'the first inscribed'); t.status(r, two, 'ignored', 'the second'); }
});
/** An editor with a did:btco DID on a sat this evidence does not read. */
const btcoEditor = () => { const chain = new Chain(); const b = new BtcoSigner(chain); b.inscribe(); return { b, options: { chain, before: (w) => w.entry((s) => { s.asset.editors = [grant(b, { name: true })]; }) } }; };
for (const [id, title] of [['T9-108', 'a did:btco signer’s sat not read'], ['T9-114', 'a post-anchor inscription that depends on an unread sat']]) row(id, title, async (t) => { const { b, options } = btcoEditor(); const { r, ids } = await later(t, title, (a) => ({ entry: a.world.rename('x', { by: b, editor: true }), evidence: { reads: { [b.sat]: null } } }), 'unverifiable', { options }); t.axes(r, { identity: 'complete' }); t.diagnostic(r, 'inscription-unverifiable'); });
const waiting = async (t, { read = false, spoil = false } = {}) => { const { b, options } = btcoEditor(); const a = anchored(options); const h = a.world.head; const x = a.world.rename('x', { by: b, editor: true, push: false }); if (spoil) b.replaceKey(); a.chain.publish(a.world, a.sat, [x]); const y = a.world.rename('y', { parent: h, push: false }); a.chain.publish(a.world, a.sat, [y]); const z = a.world.rename('z', { parent: x, push: false }); a.chain.publish(a.world, a.sat, [z]); return { r: await t.report(a.chain.evidence(a.world, read ? {} : { reads: { [b.sat]: null } })), x, y, z, a }; };
row('T9-112', 'a valid publication after an unverifiable one', async (t) => { const { r, x, y } = await waiting(t); t.status(r, x, 'unverifiable'); t.status(r, y, 'waiting'); t.ok(r.diagnostics.some((d) => d.code === 'publication-waiting' && d.rule === 'P9.36'), 'no publication-waiting'); });
row('T9-117', 'a publication extending an unverifiable one', async (t) => { const { r, z } = await waiting(t); t.status(r, z, 'waiting'); const done = await waiting(t, { read: true }); t.status(done.r, done.z, 'accepted', 'once accepted'); const bad = await waiting(t, { read: true, spoil: true }); t.status(bad.r, bad.z, 'ignored', 'once rejected'); });
row('T9-122', 'a signer’s sat with no list', async (t) => { const { r, x, y, z } = await waiting(t); t.status(r, x, 'unverifiable'); t.status(r, y, 'waiting'); t.status(r, z, 'waiting'); });
row('T9-113', 'the unverifiable inscription proves invalid', async (t) => { const { r, x, y } = await waiting(t, { read: true, spoil: true }); t.status(r, x, 'rejected'); t.status(r, y, 'accepted'); t.equal(r.checkpoint, y.versionId, 'checkpoint'); });
row('T9-123', 'once the sat is read in full', async (t) => { const { r, x, y, z } = await waiting(t, { read: true }); t.status(r, x, 'accepted'); t.status(r, y, 'ignored'); t.equal(r.checkpoint, z.versionId, 'checkpoint'); });
const forkEvidence = (a, other) => ({ histories: [{ did: a.author.did, log: other.log() }] });
row('T9-109', 'a named version the logs hold only under another versionId', async (t) => { const { r } = await later(t, 'a fork', (a) => { const other = forked(a.author, 1); a.author.replaceKey(); return { entry: a.world.rename('x'), evidence: forkEvidence(a, other) }; }, 'unverifiable'); t.ok(r.diagnostics.some((d) => d.code === 'signer-version-missing'), 'no signer-version-missing'); });
row('T9-115', 'the same in the anchoring publication', async (t) => { const author = webvh(); const other = forked(author, 1); author.replaceKey(); const a = anchored({ author }); const r = await t.report(a.chain.evidence(a.world, forkEvidence(a, other))); t.axes(r, { identity: 'incomplete' }); t.ok(!r.entries.some((e) => e.status === 'rejected'), 'an entry is rejected'); t.ok(r.diagnostics.some((d) => d.code === 'signer-version-missing'), 'no signer-version-missing'); });
row('T9-116', 'a check that fails without the missing evidence', async (t) => { const { b, options } = btcoEditor(); await later(t, 'outside its grant', (a) => ({ entry: a.world.edit('x', { by: b, editor: true }), evidence: { reads: { [b.sat]: null } } }), 'rejected', { options }); });
row('T9-124', 'the first matching row decides', async (t) => { const { b, options } = btcoEditor(); await later(t, 'rows 1 and 4', (a) => ({ entry: a.world.entry((s) => { s.asset.metadata = { a: 1 }; }, { by: b, editor: true }), evidence: { reads: { [b.sat]: null } } }), 'rejected', { options }); });
row('T9-118', 'the default check beside an unverifiable inscription', async (t) => { const { r } = await waiting(t); check(t, r, 'defaultCheck', true, 'unverifiable'); t.ok(r.bitcoin?.unverifiable?.length === 1 && r.bitcoin?.waiting?.length === 2, 'the list is not in the report'); }, { needs: ['verify', 'defaultCheck'] });
row('T9-119', 'an unread inscription before the named version', async (t) => {
  const o = optionsByBtco();
  await later(t, 'a gap', (a) => {
    const unread = a.author.inscribe({ ...a.author.keys, 'key-2': freshKey() }); a.author.inscribe(a.author.keys);
    return { entry: a.world.rename('x'), evidence: { unread: [unread] } };
  }, 'unverifiable', { options: o });
});
row('T9-120', 'the network, tip and depth', async (t) => { const a = anchored(); const ev = a.chain.evidence(a.world); const r = await t.report(ev); t.equal(r.evidence?.network, 'regtest', 'network'); t.equal(r.evidence?.tip, ev.tip, 'tip'); t.equal(r.evidence?.depth, ev.depth, 'depth'); });
row('T9-121', 'a signed anchoring entry not on its sat', async (t) => { const a = anchored(); const r = await t.report(a.chain.evidence(a.world, { logs: [a.world.entries], reads: { [a.sat]: { omit: a.ids } } })); t.axes(r, { bitcoin: 'not-anchored' }); t.status(r, a.world.head, 'ignored'); });
row('T9-135', 'the anchoring publication is gone', async (t) => { const a = anchored({ before: (w) => { w.edit('two'); w.rename('three'); } }); const r = await t.report(a.chain.evidence(a.world, { logs: [a.world.entries], resources: [...a.world.resources.values()], reads: { [a.sat]: { omit: a.ids } } })); t.axes(r, { bitcoin: 'not-anchored', state: 'valid-as-of', outcome: 'verified' }); t.equal(r.checkpoint, a.world.entries[2].versionId, 'checkpoint'); t.status(r, a.world.head, 'ignored'); t.equal(t.label(r, a.world.entries[2])?.ordering, 'claimed', 'ordering'); });
row('T9-136', 'the same with the sat not read in full', async (t) => { const a = anchored(); const r = await t.report(a.chain.evidence(a.world, { logs: [a.world.entries], reads: { [a.sat]: { omit: a.ids, complete: false } } })); t.axes(r, { bitcoin: 'missing-evidence' }); t.status(r, a.world.head, 'unchecked'); t.diagnostic(r, 'anchoring-sat-not-read'); });
const btcoAuthorCase = (options = {}) => { const o = optionsByBtco(); const e = webvh(); return { o, e, options: { ...o, before: (w) => w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }) } }; };
row('T9-130', 'an editor entry while the did:btco author’s sat is unread', async (t) => {
  const { o, e, options } = btcoAuthorCase(); const tipRead = {}; const late = o.chain; await later(t, 'unread after the anchor', (a) => { const id = a.author.inscribe({ ...a.author.keys, 'key-2': freshKey() }); return { entry: a.world.rename('x', { by: e, editor: true }), signers: [e], evidence: { unread: [id] } }; }, 'unverifiable', { options });
});
row('T9-131', 'the same with the sat read and no deactivation', async (t) => { const { e, options } = btcoAuthorCase(); const { r, entry } = await later(t, 'read in full', (a) => ({ entry: a.world.rename('x', { by: e, editor: true }), signers: [e] }), 'accepted', { options }); t.equal(t.label(r, entry)?.ordering, 'chain-ordered', 'ordering'); });
row('T9-132', 'the same with the author deactivated first', async (t) => { const { e, options } = btcoAuthorCase(); await later(t, 'deactivated', (a) => { a.author.deactivate(); return { entry: a.world.rename('x', { by: e, editor: true }), signers: [e] }; }, 'rejected', { options }); });
row('T9-133', 'a did:btco editor beside a did:webvh author', async (t) => {
  let c = btcoEditor(); await later(t, '(a) unread', (a) => ({ entry: a.world.rename('x', { by: c.b, editor: true }), evidence: { reads: { [c.b.sat]: null } } }), 'unverifiable', { options: c.options });
  c = btcoEditor(); await later(t, '(b) author deactivated', (a) => { const e = a.world.rename('x', { by: c.b, editor: true }); a.author.deactivate(); return e; }, 'accepted', { options: c.options });
  c = btcoEditor(); await later(t, '(c) read', (a) => a.world.rename('x', { by: c.b, editor: true }), 'accepted', { options: c.options });
});
row('T9-140', 'a signer’s log is withheld', async (t) => {
  const a = anchored(); const r = await t.report(a.chain.evidence(a.world, { histories: [] })); t.axes(r, { identity: 'incomplete', outcome: 'incomplete', bitcoin: 'undetermined' }, '(a)'); for (const e of a.world.entries) t.status(r, e, 'unchecked'); t.diagnostic(r, 'signer-history-missing', { kind: 'signer', id: a.author.did }, 'P5.6');
  const e = webvh(); await later(t, '(b)', (b) => b.world.rename('x', { by: e, editor: true }), 'unverifiable', { options: { before: (w) => w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }) } });
});
row('T9-143', 'one confirmation', async (t) => { const a = anchored(); const r = await t.report(a.chain.evidence(a.world, { tip: a.chain.tip(0) })); t.axes(r, { outcome: 'verified', bitcoin: 'anchored' }); t.equal(r.bitcoin?.holder?.uniqueness, 'provisional', 'uniqueness'); check(t, r, 'transferCheck', false, 'one confirmation'); t.equal(r.diagnostics.map((d) => d.code).filter((c) => c !== 'resource-missing'), ['insufficient-depth'], 'diagnostics'); }, { needs: ['verify', 'transferCheck'] });
const missingHistory = async (t, what, log) => { const a = anchored(); const r = await t.report(a.chain.evidence(a.world, { histories: [{ did: a.author.did, log: log(a.author) }] })); t.axes(r, { identity: 'incomplete', outcome: 'incomplete' }, what); t.diagnostic(r, 'signer-history-missing', { kind: 'signer', id: a.author.did }, 'P5.6'); t.ok(!r.entries.some((e) => ['accepted', 'rejected'].includes(e.status)), `${what}: an entry is decided`); };
row('T9-144', 'a signer log without its genesis, or that does not verify', async (t) => { await missingHistory(t, 'no genesis', (s) => { s.replaceKey(); return s.log().split('\n').slice(1).join('\n'); }); await missingHistory(t, 'a changed entry', (s) => s.log().replace('assertionMethod"', 'assertionMethod" ').replace('"versionTime":"2026', '"versionTime":"2025')); });
const failing = (s) => { s.replaceKey(); return s.log(1) + s.log().split('\n')[1].replace('"versionTime":"2026', '"versionTime":"2027') + '\n'; };
row('T9-149', 'a log that fails at a later version, alone', (t) => missingHistory(t, 'failing at version 2', failing));
row('T9-148', 'a verifying and a failing log', async (t) => { const a = anchored(); const good = { did: a.author.did, log: a.author.log(), source: 'good' }; const bad = { did: a.author.did, log: failing(a.author), source: 'bad' }; const rs = []; for (const h of [[good, bad], [bad, good]]) { const r = await t.report(a.chain.evidence(a.world, { histories: h })); t.axes(r, { bitcoin: 'anchored', outcome: 'verified' }); rs.push(r); } t.ok(sameResult(...rs), 'input order changes the report'); });
row('T9-150', 'two verifying logs that fork', async (t) => {
  const author = webvh(); const other = forked(author, 1); author.replaceKey(); const a = anchored({ author }); const rs = []; for (const h of [[author, other], [other, author]]) { const r = await t.report(a.chain.evidence(a.world, { histories: h.map((s) => ({ did: s.did, log: s.log(), source: s.versionId })) })); t.axes(r, { bitcoin: 'anchored', outcome: 'verified' }); rs.push(r); } t.ok(sameResult(...rs), 'input order changes the report');
  const third = forked(author, 1); const r = await t.report(a.chain.evidence(a.world, { histories: [other, third].map((s) => ({ did: s.did, log: s.log(), source: s.versionId })) })); t.ok(!r.entries.some((e) => e.status === 'rejected'), 'rejected for want of a version'); t.ok(r.diagnostics.some((d) => d.code === 'signer-version-missing'), 'no signer-version-missing');
});
const undecided = async (t, c, options, missing) => { const r = await t.report(c.chain.evidence(c.world, { tip: c.chain.tip(5), ...options })); t.axes(r, { bitcoin: 'anchored', outcome: 'verified' }); t.equal(r.bitcoin?.sat, btcoDid(c.x), 'the later one is the anchor'); t.equal(r.bitcoin?.undecidedEarlierAnchors, [{ inscription: c.ids.y, sat: btcoDid(c.y), missing }], 'undecidedEarlierAnchors'); t.equal(r.bitcoin?.conflictingAnchors?.length, 0, 'conflicting anchors'); t.equal(r.bitcoin?.unverifiable?.length, 0, 'unverifiable'); check(t, r, 'defaultCheck', true, 'undecided earlier'); check(t, r, 'transferCheck', false, 'undecided earlier'); return r; };
/** Y, the earlier anchoring publication, holds an entry by an editor whose evidence may be missing. */
const earlierWithEditor = (editor, chain = new Chain()) => { const author = webvh(); const world = new World(author); const [x, y] = [freshSat(), freshSat()]; world.entry((s) => { s.asset.editors = [grant(editor, { name: true })]; }); const base = [...world.entries]; const ex = world.anchorEntry(x, { push: false }); const m = world.rename('m', { by: editor, editor: true, push: false }); const ey = world.anchorEntry(y, { parent: m, push: false }); const ids = { y: chain.publish(world, y, [...base, m, ey])[0], x: chain.publish(world, x, [...base, ex])[0] }; world.entries.push(ex); return { author, world, chain, x, y, ex, ey, ids, editor }; };
row('T9-145', 'an earlier publication elsewhere that cannot be decided', async (t) => {
  const e = webvh(); await undecided(t, earlierWithEditor(e), {}, [{ kind: 'signer', id: e.did }]);
  const chain = new Chain(); const b = new BtcoSigner(chain); b.inscribe(); await undecided(t, earlierWithEditor(b, chain), { reads: { [b.sat]: null } }, [{ kind: 'sat', id: b.did }]);
}, { needs: ['verify', 'defaultCheck', 'transferCheck'] });
row('T9-146', 'the same once it can be decided', async (t) => { const e = webvh(); const c = earlierWithEditor(e); const r = await t.report(c.chain.evidence(c.world, { histories: [c.author, e] })); t.equal(r.bitcoin?.sat, btcoDid(c.y), 'the earlier one is the anchor'); t.equal(r.bitcoin?.conflictingAnchors?.length, 1, 'conflicting anchors'); });
row('T9-147', 'an earlier publication of another Original', async (t) => { const a = anchored(); const chain = new Chain(); const w2 = new World(webvh()); const s2 = freshSat(); w2.anchorEntry(s2); chain.publish(w2, s2, w2.entries); chain.publish(a.world, a.sat, a.world.entries); const r = await t.report(chain.evidence(a.world)); t.axes(r, { bitcoin: 'anchored', outcome: 'verified' }); t.equal([r.bitcoin?.conflictingAnchors, r.bitcoin?.undecidedEarlierAnchors], [[], []], 'other anchors'); });
row('T9-155', 'an earlier publication naming a version no log holds', async (t) => {
  let v1; const c = twoSats({ yBy: (w, a) => { v1 = a.log(1); a.replaceKey(); } }); const r = await undecided(t, c, { histories: [{ did: c.author.did, log: v1 }] }, [{ kind: 'signer', id: c.author.did, versionId: c.author.versionId }]);
  const full = await t.report(c.chain.evidence(c.world, { tip: c.chain.tip(5) })); t.equal(full.bitcoin?.sat, btcoDid(c.y), 'with version 2'); t.equal(full.bitcoin?.conflictingAnchors?.length, 1, 'conflicting anchors');
}, { needs: ['verify', 'defaultCheck', 'transferCheck'] });
