// Section 5 rows that depend on chain order: did:btco signers.
import { row, later, noAnchor, anchors, anchored, webvh, World, Chain, BtcoSigner, grant, freshKey, freshSat, rawEnvelope, encode, utf8, clone, input, btcoDid, concat } from './_kit.mjs';

/** An Original by a did:btco author whose version 1 is inscribed before the anchor. */
export const byBtco = (options = {}) => { const chain = options.chain ?? new Chain(); const author = new BtcoSigner(chain); author.inscribe(); return anchored({ ...options, author, chain }); };

row('T5-014', 'a did:btco author needs no host', async (t) => { const a = byBtco(); const r = await t.report(a.chain.evidence(a.world, { histories: [] })); t.axes(r, { bitcoin: 'anchored', outcome: 'verified', identity: 'complete' }); });
row('T5-015', 'an author version later in the same block is not in effect', async (t) => {
  // The key is removed after the entry in the same block, so the entry is still by a listed key.
  await later(t, 'the removal comes after', (a) => { const e = a.world.rename('x'); const h = a.chain.height + 1; a.chain.publish(a.world, a.sat, [e], {}, { height: h, txIndex: 1 }); a.author.replaceKey({ height: h, txIndex: 2 }); return { entry: e, published: true }; }, 'accepted', { options: { ...optionsByBtco() } });
  await later(t, 'the removal comes before', (a) => { const e = a.world.rename('x'); const h = a.chain.height + 1; a.author.replaceKey({ height: h, txIndex: 1 }); a.chain.publish(a.world, a.sat, [e], {}, { height: h, txIndex: 2 }); return { entry: e, published: true }; }, 'rejected', { options: { ...optionsByBtco() } });
});
function optionsByBtco() { const chain = new Chain(); const author = new BtcoSigner(chain); author.inscribe(); return { author, chain }; }
export { optionsByBtco };
row('T5-016', 'a version inscribed after the DID was deactivated', async (t) => {
  await later(t, 'a version after deactivation', (a) => { a.author.deactivate(); a.author.replaceKey(); return a.world.rename('x'); }, 'rejected', { options: optionsByBtco() });
});
row('T5-021', 'an author version inscribed in a later block', async (t) => {
  await later(t, 'a later block', (a) => {
    const h = a.chain.height; a.author.replaceKey({ height: h + 2 }); const e = a.world.rename('x');
    a.chain.publish(a.world, a.sat, [e], {}, { height: h + 1 }); return { entry: e, published: true };
  }, 'rejected', { options: optionsByBtco() });
});
const sameBlock = (versionTx, entryTx) => (a) => { const h = a.chain.height + 1; a.author.replaceKey({ height: h, txIndex: versionTx }); const e = a.world.rename('x'); a.chain.publish(a.world, a.sat, [e], {}, { height: h, txIndex: entryTx }); return { entry: e, published: true }; };
row('T5-022', 'an author version later in the same block, named by the entry', (t) => later(t, 'version after the entry', sameBlock(2, 1), 'rejected', { options: optionsByBtco() }));
row('T5-023', 'an author version earlier in the same block, named by the entry', (t) => later(t, 'version before the entry', sameBlock(1, 2), 'accepted', { options: optionsByBtco() }));
row('T5-024', 'an entry before the anchor names an author version inscribed after it', async (t) => {
  await noAnchor(t, 'a version after the publication', () => {
    const o = optionsByBtco(); const h = o.chain.height; const world = new World(o.author); const sat = freshSat();
    o.author.rotate2 = o.author.inscribe({ ...o.author.keys, 'key-2': freshKey() }, { height: h + 5 });
    world.rename('by the later version'); world.anchorEntry(sat);
    o.chain.publish(world, sat, world.entries, {}, { height: h + 2 }); return { ...o, world, sat };
  });
});
row('T5-025', 'a key a later preceding version removed', (t) => later(t, 'the removed key', (a) => { const ref = a.author.ref(); const k = a.author.key; a.author.replaceKey(); return a.world.rename('x', { ref, signWith: k }); }, 'rejected', { options: optionsByBtco() }));
row('T5-026', 'a DID version reported on another sat', async (t) => {
  await later(t, 'a version on the wrong sat', (a) => {
    const k = freshKey('stray'); const wrong = freshSat();
    const [id] = a.chain.inscribe(wrong, [rawEnvelope({ contentType: 'text/plain', metadata: encode(a.author.document({ 'key-2': k })), body: utf8('did') })]);
    return a.world.rename('x', { ref: { did: a.author.did, verificationMethod: `${a.author.did}#key-2`, versionId: id }, signWith: k });
  }, 'rejected', { options: optionsByBtco() });
});
row('T5-028', 'an earlier entry under a key since rotated, the anchoring entry under the new key', async (t) => {
  await anchors(t, 'rotated before anchoring', () => { const o = optionsByBtco(); const world = new World(o.author); world.edit('two'); o.author.replaceKey(); const sat = freshSat(); world.anchorEntry(sat); o.chain.publish(world, sat, world.entries); return { ...o, world, sat }; });
});
row('T5-029', 'an anchoring entry under a removed key', async (t) => {
  await noAnchor(t, 'K1 removed before the publication', () => { const o = optionsByBtco(); const world = new World(o.author); const sat = freshSat(); world.anchorEntry(sat); o.author.replaceKey(); o.chain.publish(world, sat, world.entries); return { ...o, world, sat }; });
});
row('T5-031', 'an editor adds a version with its preview; an editor changes the preview without cause', async (t) => {
  const setup = (allowed) => { const editor = webvh(); const bytes = utf8('first preview'); return { editor, options: { body: 'preview', preview: desc(bytes), before: (w) => { w.resources.set(desc(bytes).digest, bytes); w.entry((s) => { s.asset.editors = [grant(editor, allowed)]; }); } } }; };
  const { descriptor: desc } = await import('./_kit.mjs');
  const second = utf8('second preview');
  const edit = (editor, change) => (a) => { a.world.resources.set(desc(second).digest, second); return { entry: a.world.entry((s) => change(s, a.world), { by: editor, editor: true }), signers: [editor] }; };
  let s = setup({ resource: true });
  await later(t, 'a version and its preview', edit(s.editor, (st, w) => { w.version(st, 'version 2'); st.asset.preview = desc(second); }), 'accepted', { options: s.options });
  s = setup({ name: true });
  await later(t, 'a preview removed without the grant', edit(s.editor, (st) => { st.asset.name = 'x'; delete st.asset.preview; st.asset.body = 'none'; }), 'rejected', { options: s.options });
  s = setup({ resource: true });
  await later(t, 'a preview changed with no new version', edit(s.editor, (st) => { st.asset.preview = desc(second); }), 'rejected', { options: s.options });
});
row('T5-050', 'an entry naming a did:btco version its history does not hold', (t) => later(t, 'an unknown version', (a) => a.world.rename('x', { ref: { ...a.author.ref(), versionId: a.ids[0] } }), 'rejected', { options: optionsByBtco() }));
row('T5-052', 'a delegated or encoded body with its own DID document', async (t) => {
  for (const [what, extra] of [['a delegate', [[11, new Uint8Array(32).fill(7)]]], ['a content encoding', [[9, utf8('br')]]]]) {
    await later(t, what, (a) => {
      const k = freshKey('next'); a.author.key = k; a.author.keys = { 'key-2': k };
      const [id] = a.chain.inscribe(a.author.sat, [rawEnvelope({ contentType: 'text/plain', metadata: encode(a.author.document()), extra, body: utf8('x') })]);
      a.author.versions.push(id); return a.world.rename('x');
    }, 'accepted', { options: optionsByBtco() });
  }
});
row('T5-053', 'an unread inscription on the DID’s sat', async (t) => {
  await later(t, 'after the anchor', (a) => { const id = a.author.inscribe({ ...a.author.keys, 'key-2': freshKey() }); return { entry: a.world.rename('x'), evidence: { unread: [id] } }; }, 'unverifiable', { options: optionsByBtco() });
  const o = optionsByBtco(); const extra = o.author.inscribe({ ...o.author.keys, 'key-2': freshKey() });
  const a = anchored(o); const r = await t.report(a.chain.evidence(a.world, { unread: [extra] }));
  t.axes(r, { identity: 'incomplete', outcome: 'incomplete' }, 'in the anchoring publication');
});
row('T5-064', 'the author’s sat in the output of the anchoring sat', async (t) => {
  const run = async (same) => {
    const a = byBtco(); const h = a.chain.holder(a.sat);
    a.chain.holders.set(a.author.sat, same ? h : { address: h.address, outpoint: a.chain.holder(a.author.sat).outpoint });
    return { a, r: await t.report(a.chain.evidence(a.world)) };
  };
  const one = await run(true);
  t.diagnostic(one.r, 'signer-sat-with-holder', { kind: 'sat', id: one.a.author.did }, 'P5.13');
  if (t.adapter.defaultCheck) t.ok(t.adapter.defaultCheck(one.r), 'the default check fails');
  if (t.adapter.transferCheck) t.ok(t.adapter.transferCheck(one.r), 'the transfer check fails');
  t.noDiagnostic((await run(false)).r, 'signer-sat-with-holder');
});
