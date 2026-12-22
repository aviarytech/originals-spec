// Section 3 (identifiers) and section 4 (resources).
import { row, start, refuses, accepts, refusesGenesis, evidence, webvh, World, Chain, anchored, clone, digest, utf8, input, descriptor, btcoDid, jcs, hash64, MULTIKEY_CONTEXT, encode, rawEnvelope, freshKey } from './_kit.mjs';

row('T3-001', 'a report asked for another did:og than the log holds', async (t) => {
  const { world } = start();
  t.verified(await t.report(evidence(world)));
  const other = start().world;
  const r = await t.report(evidence(world, { original: other.did }));
  t.axes(r, { binding: 'unbound', outcome: 'invalid' }, 'another Original’s ID');
});
row('T3-002', 'a did:vh log is not an Original', async (t) => {
  const { world } = start(); const s = webvh(); s.replaceKey();
  const r = await t.report(evidence(world, { logs: [utf8(s.log())] }));
  t.ok(r.axes.outcome !== 'verified', 'a signer’s own DID log was reported as an Originals-verified log');
});
row('T3-006', 'the derived DID document', async (t) => {
  const { author, world } = start();
  world.entry((s) => s.asset.aliases.push(webvh().did));
  const doc = await t.adapter.derive(world.head, world);
  t.equal(doc.id, world.did, 'id');
  t.equal(doc.controller, author.did, 'controller');
  t.equal(doc.alsoKnownAs, world.head.state.asset.aliases, 'alsoKnownAs');
  t.ok(doc.service?.some((s) => s.id === '#files' || s.id === `${world.did}#files`), 'no #files service');
  t.equal(doc, await t.adapter.derive(clone(world.head), world), 'the same entry derived twice');
}, { needs: 'derive' });
row('T3-008', 'a did:btco DID document on the anchoring sat is not part of the Original', async (t) => {
  const a = anchored();
  const before = await t.report(a.chain.evidence(a.world));
  t.axes(before, { bitcoin: 'anchored', outcome: 'verified' }, 'control');
  const did = btcoDid(a.sat); const k = freshKey('holder');
  const doc = { '@context': MULTIKEY_CONTEXT, id: did, verificationMethod: [{ id: `${did}#key-1`, type: 'Multikey', controller: did, publicKeyMultibase: k.multikey }], assertionMethod: [`${did}#key-1`] };
  a.chain.inscribe(a.sat, [rawEnvelope({ contentType: 'text/plain', metadata: encode(doc), body: utf8('did') })]);
  const r = await t.report(a.chain.evidence(a.world));
  t.axes(r, { bitcoin: 'anchored', outcome: 'verified', state: 'current' }, 'after the holder’s DID document');
  t.equal(r.checkpoint, before.checkpoint, 'checkpoint');
  t.equal(r.entries, before.entries, 'entries');
});
row('T3-010', 'a target checkpoint that is not in the evidence', async (t) => {
  const { world } = start(); const target = `7-${world.head.versionId.split('-')[1]}`;
  const r = await t.report(evidence(world, { checkpoint: target }));
  t.ok(r.checkpoint === null, `the report substitutes ${r.checkpoint}`);
  t.diagnostic(r, 'target-missing', { kind: 'entry', id: target }, 'P3.2');
});
row('T3-013', 'a named target that is missing', async (t) => {
  const { world } = start(); const target = start().world.head.versionId;
  const r = await t.report(evidence(world, { checkpoint: target }));
  t.axes(r, { state: 'none', outcome: 'incomplete' });
  t.diagnostic(r, 'target-missing', { kind: 'entry', id: target }, 'P3.2');
});

row('T4-001', 'resource bytes changed by one byte', async (t) => {
  const { world } = start();
  const [first, second] = [...world.resources.values()];
  const changed = Uint8Array.from(second); changed[0] ^= 1;
  const ev = evidence(world, { resources: [first] });
  // A copy the caller says is version 2, as a file of a bundle at its digest path would be.
  ev.inputs.push(input('resource', `resources/${digest(second)}`, changed));
  const r = await t.report(ev);
  t.axes(r, { availability: 'partial', outcome: 'verified' });
  t.ok(r.diagnostics.some((d) => ['resource-mismatch', 'resource-missing'].includes(d.code) && d.item.id === digest(second)), 'the changed version is not listed');
});
row('T4-004', 'an entry with no resource, or several', async (t) => {
  await refuses(t, 'no resource', (w) => w.entry((s) => { delete s.asset.resource; }), { rules: ['P4.1', 'P14.5'] });
  await refuses(t, 'a list of resources', (w) => w.entry((s) => { s.asset.resource = [s.asset.resource, descriptor(utf8('b'))]; }), { rules: ['P4.1', 'P14.5'] });
  await refuses(t, 'a resources member', (w) => w.entry((s) => { s.asset.resources = [s.asset.resource]; }), { rules: ['P4.1', 'P14.5', 'P14.4'] });
});
row('T4-006', 'a null name', (t) => refuses(t, 'name null', (w) => w.rename(null), { rules: ['P4.6', 'P14.5'] }));
row('T4-007', 'an edit that leaves the resource alone has empty transitions', async (t) => {
  await accepts(t, 'a new name', (w) => w.rename('A new name'));
  await refuses(t, 'a transition with no new version', (w) => w.entry((s) => { s.asset.name = 'x'; s.transitions = [{ from: s.asset.resource.digest, to: s.asset.resource.digest }]; }), { rules: ['P4.4', 'P14.4', 'P14.6'] });
});
row('T4-008', 'a digest in an unlisted algorithm', async (t) => {
  const r = await refuses(t, 'a SHA-512 multihash', (w) => w.entry((s) => {
    const to = 'z8Vx' + 'a'.repeat(84); const from = s.asset.resource.digest;
    s.asset.resource = { ...s.asset.resource, digest: to }; s.transitions = [{ from, to }];
  }), { rules: ['P4.2', 'P14.7'] });
  t.axes(r, { history: 'invalid' });
});
row('T4-009', 'an edit that changes only the media type', (t) => accepts(t, 'mediaType only', (w) => w.entry((s) => {
  const d = s.asset.resource.digest; s.asset.resource.mediaType = 'text/markdown'; s.transitions = [{ from: d, to: d }];
})));
row('T4-010', 'a media type change with empty transitions', (t) => refuses(t, 'no transition', (w) => w.entry((s) => { s.asset.resource.mediaType = 'text/markdown'; }), { rules: ['P14.4', 'P14.6'] }));
