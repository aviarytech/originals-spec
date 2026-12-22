// Section 7: histories, freshness, availability, reports and checks.
import { row, forked, start, accepts, evidence, bundle, bundleEvidence, webvh, vh, World, Chain, anchored, later, grant, clone, freshKey, utf8, jcs, digest, input, btcoDid, OBTAINED, logBytes, BtcoSigner, freshSat } from './_kit.mjs';
import { sameReport, sameResult } from '../lib/harness.mjs';
import { optionsByBtco } from './05-btco.mjs';

const historyOf = (s, to, extra = {}) => ({ did: s.did, log: s.log(to), ...extra });

row('T7-001', 'a complete bundle verifies alone', async (t) => {
  for (const make of [webvh, vh]) {
    const { world: w } = start({ author: make() });
    const loose = await t.report(evidence(w)); const r = await t.report(bundleEvidence(w, bundle(w)));
    t.verified(r, 'the bundle'); t.axes(r, { offline: 'self-contained', availability: 'complete' }); t.equal(r.checkpoint, loose.checkpoint, 'checkpoint');
    t.equal(r.entries, loose.entries, 'entries');
  }
});
row('T7-002', 'missing bytes of an old version', async (t) => {
  const { world: w } = start(); const [first, second] = [...w.resources.values()];
  const r = await t.report(evidence(w, { resources: [second] }));
  t.axes(r, { availability: 'partial', outcome: 'verified' }); t.diagnostic(r, 'resource-missing', { kind: 'resource', id: digest(first), versionId: w.entries[0].versionId }, 'P7.4');
});
row('T7-004', 'an old prefix is never current', async (t) => {
  const { world: w } = start(); w.rename('newer');
  const r = await t.report(evidence(w, { logs: [w.entries.slice(0, 2)] }));
  t.axes(r, { state: 'valid-as-of' }); t.equal(r.checkpoint, w.entries[1].versionId, 'checkpoint');
});
const check = (t, r, name, expected, what) => { if (t.adapter[name]) t.ok(t.adapter[name](r) === expected, `${what}: the ${name} ${expected ? 'fails' : 'passes'}`); };
row('T7-005', 'an entry signed by a removed key', async (t) => {
  const { author, world: w } = start(); author.replaceKey();
  const r = await t.report(evidence(w)); const l = t.label(r, w.head);
  t.equal(l?.authority, 'key-removed-since', 'authority of the entry'); t.equal(l?.ordering, 'claimed', 'ordering'); t.axes(r, { authority: 'historical', history: 'valid' });
  check(t, r, 'defaultCheck', false, 'unanchored');
  await later(t, 'did:btco, removed before the inscription', (a) => { const e = a.world.rename('x'); a.author.replaceKey(); return e; }, 'rejected', { options: optionsByBtco() });
  await later(t, 'did:webvh, removed since', (a) => { const e = a.world.rename('x'); a.author.replaceKey(); return e; }, 'accepted');
}, { needs: ['verify', 'defaultCheck'] });
row('T7-006', 'an inscribed entry whose signer has a newer version', async (t) => {
  for (const make of [webvh, vh]) for (const change of ['replaceKey', 'deactivate']) {
    await later(t, `${change} after the entry`, (a) => { const e = a.world.rename('x'); a.author[change](); return e; }, 'accepted', { options: { author: make() } });
  }
  const a = anchored(); a.author.replaceKey(); t.axes(await t.report(a.chain.evidence(a.world)), { bitcoin: 'anchored', outcome: 'verified', authority: 'current' }, 'in the anchoring publication');
});
row('T7-007', 'an entry after the author DID is deactivated', async (t) => {
  const { author, world: w } = start(); author.deactivate(); const e = w.rename('after');
  const r = await t.report(evidence(w)); t.equal(t.label(r, e)?.authority, 'did-deactivated-since', 'authority of the entry'); check(t, r, 'defaultCheck', false, 'unanchored');
  await later(t, 'did:btco, inscribed after the deactivation', (a) => { const x = a.world.rename('x'); a.author.deactivate(); return x; }, 'rejected', { options: optionsByBtco() });
}, { needs: ['verify', 'defaultCheck'] });
row('T7-008', 'an older and a newer copy of the author’s log', async (t) => {
  const { author, world: w } = start(); author.replaceKey();
  const r = await t.report(evidence(w, { histories: [historyOf(author, 1, { source: 'served' }), historyOf(author, 2, { source: 'retained' })] }));
  const s = r.signers.find((x) => x.did === author.did);
  t.equal(s?.latestVersionId, author.versionId, 'latestVersionId'); t.equal(s?.source, 'retained', 'source'); t.equal(t.label(r, w.head)?.authority, 'key-removed-since', 'authority');
});
row('T7-012', 'an anchored Original without its version bytes', async (t) => {
  const a = anchored(); const r = await t.report(a.chain.evidence(a.world));
  t.axes(r, { outcome: 'verified', bitcoin: 'anchored', availability: ['partial', 'none'] }); t.ok(r.diagnostics.some((d) => d.code === 'resource-missing'), 'the missing version is not listed');
});
const editorSetup = (editorMake = webvh) => { const editor = editorMake(); return { editor, options: { before: (w) => { w.entry((s) => { s.asset.editors = [grant(editor, { name: true })]; }); } } }; };
row('T7-014', 'an editor entry signed by a key removed from the editor DID', async (t) => {
  const { author, world: w } = start(); const e = webvh(); w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }); const x = w.rename('x', { by: e, editor: true }); e.replaceKey();
  const r = await t.report(evidence(w, { histories: [author, e] })); t.equal(t.label(r, x)?.authority, 'key-removed-since', 'authority'); check(t, r, 'defaultCheck', false, 'unanchored');
  const s = editorSetup(); await later(t, 'anchored, did:webvh editor', (a) => { const y = a.world.rename('y', { by: s.editor, editor: true }); s.editor.replaceKey(); return { entry: y, signers: [s.editor] }; }, 'accepted', { options: s.options });
  const chain = new Chain(); const b = new BtcoSigner(chain); b.inscribe();
  await later(t, 'anchored, did:btco editor', (a) => { const y = a.world.rename('y', { by: b, editor: true }); b.replaceKey(); return y; }, 'rejected', { options: { chain, before: (wd) => wd.entry((st) => { st.asset.editors = [grant(b, { name: true })]; }) } });
}, { needs: ['verify', 'defaultCheck'] });
row('T7-015', 'an editor entry after the author DID is deactivated', async (t) => {
  const { author, world: w } = start(); const e = webvh(); w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }); author.deactivate(); const x = w.rename('x', { by: e, editor: true });
  const r = await t.report(evidence(w, { histories: [author, e] })); t.equal(t.label(r, x)?.authority, 'did-deactivated-since', 'authority'); check(t, r, 'defaultCheck', false, 'unanchored');
  const s = editorSetup(); const o = optionsByBtco();
  await later(t, 'anchored, did:btco author', (a) => { a.author.deactivate(); return { entry: a.world.rename('y', { by: s.editor, editor: true }), signers: [s.editor] }; }, 'rejected', { options: { ...o, ...s.options } });
  const s2 = editorSetup(); await later(t, 'anchored, did:webvh author', (a) => { a.author.deactivate(); return { entry: a.world.rename('y', { by: s2.editor, editor: true }), signers: [s2.editor] }; }, 'accepted', { options: s2.options });
}, { needs: ['verify', 'defaultCheck'] });
row('T7-016', 'the editor’s history is missing', async (t) => {
  const { author, world: w } = start(); const e = webvh(); w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }); const x = w.rename('x', { by: e, editor: true });
  const r = await t.report(evidence(w, { histories: [author] })); t.status(r, x, 'unchecked'); t.axes(r, { identity: 'incomplete', outcome: 'incomplete' }); t.ok(r.axes.state !== 'current', 'state current');
  t.diagnostic(r, 'signer-history-missing', { kind: 'signer', id: e.did }, 'P5.6');
  const s = editorSetup(); await later(t, 'after the anchor', (a) => a.world.rename('y', { by: s.editor, editor: true }), 'unverifiable', { options: s.options });
});
row('T7-017', 'an unanchored Original with complete evidence is only valid as of its checkpoint', async (t) => {
  const { author, world: w } = start(); const r = await t.report(evidence(w)); t.axes(r, { state: 'valid-as-of', outcome: 'verified' });
  const s = r.signers.find((x) => x.did === author.did); t.equal(s?.latestVersionId, author.versionId, 'latestVersionId'); t.equal(s?.obtained, OBTAINED, 'obtained');
});
row('T7-018', 'freshness without witnesses', async (t) => {
  const { author, world: w } = start(); const r = await t.report(evidence(w)); const s = r.signers.find((x) => x.did === author.did);
  t.equal(s?.freshness, 'not-established', 'freshness'); t.equal(s?.source, 'signer-1/did.jsonl', 'source');
});
row('T7-020', 'the old host’s log ends with a move that removes a key', async (t) => {
  const { author, world: w } = start(); author.move('moved.example.com', { 'key-2': freshKey() });
  const r = await t.report(evidence(w)); t.equal(t.label(r, w.head)?.authority, 'key-removed-since', 'the removal is applied');
  t.equal(r.signers.find((x) => x.did === author.did)?.freshness, 'not-established', 'freshness');
});
row('T7-035', 'an anchored log read without the anchor', async (t) => {
  const a = anchored({ before: (w) => w.edit('two') }); const [g, e2, anchor] = a.world.entries; const after = a.world.rename('later');
  const r = await t.report(evidence(a.world));
  t.axes(r, { bitcoin: 'missing-evidence', outcome: 'incomplete', state: 'historical-checkpoint' }); t.equal(r.checkpoint, e2.versionId, 'checkpoint');
  t.status(r, anchor, 'unchecked', 'the anchoring entry'); t.status(r, after, 'unchecked', 'a later entry'); t.diagnostic(r, 'anchoring-sat-not-read', { kind: 'sat', id: btcoDid(a.sat) }, 'P7.14');
}, { also: ['T7-039'] });
row('T7-036', 'a log with no anchoring entry', async (t) => { const { world: w } = start(); t.axes(await t.report(evidence(w)), { state: 'valid-as-of', bitcoin: ['not-anchored', 'not-read'] }); });
row('T7-034', 'a copy of the log that disagrees with the anchor', async (t) => {
  const a = anchored(); const [g] = a.world.entries; const x = a.world.rename('another branch', { parent: g, push: false });
  const r = await t.report(a.chain.evidence(a.world, { logs: [[g, x]] })); t.axes(r, { state: 'current', outcome: 'verified' }); t.equal(r.checkpoint, a.world.entries[1].versionId, 'checkpoint'); t.status(r, x, 'ignored');
});
row('T7-039', 'the bundle of an anchored Original without the anchor', async (t) => {
  const a = anchored({ before: (w) => w.edit('two') }); const r = await t.report(bundleEvidence(a.world, bundle(a.world)));
  t.axes(r, { bitcoin: 'missing-evidence', state: 'historical-checkpoint' }); t.equal(r.checkpoint, a.world.entries[1].versionId, 'checkpoint');
});
row('T7-040', 'the bundle of an Original with a did:btco signer, offline', async (t) => {
  const o = optionsByBtco(); const w = new World(o.author); const r = await t.report(bundleEvidence(w, bundle(w)));
  t.axes(r, { identity: 'incomplete', offline: 'needs-external' }); t.diagnostic(r, 'signer-sat-not-read', { kind: 'sat', id: o.author.did }, 'P9.35');
});
row('T7-045', 'the same evidence verified twice', async (t) => { const a = anchored(); const ev = a.chain.evidence(a.world); t.equal(await t.report(ev), await t.report(ev), 'the second report'); });
row('T7-046', 'with and without a newer signer version', async (t) => {
  const { author, world: w } = start(); author.replaceKey();
  const a = await t.report(evidence(w, { histories: [historyOf(author, 1)] })); const b = await t.report(evidence(w, { histories: [historyOf(author, 1), historyOf(author)] }));
  t.axes(a, { authority: 'current' }); t.axes(b, { authority: 'historical' }); t.ok(jcs(a.evidence) !== jcs(b.evidence), 'both reports name the same evidence');
});
row('T7-047', 'no silent fetch for a missing signer history', async (t) => {
  const { world: w } = start(); const real = globalThis.fetch; let calls = 0; globalThis.fetch = async () => { calls++; throw new Error('no network'); };
  try { const r = await t.report(evidence(w, { histories: [] })); t.axes(r, { identity: 'incomplete' }); } finally { globalThis.fetch = real; }
  t.ok(calls === 0, `${calls} requests were made`);
});
row('T7-049', 'entries under a removed key, endorsed by a later author entry', async (t) => {
  const { author, world: w } = start(); author.replaceKey(); w.rename('with K2');
  const r = await t.report(evidence(w)); for (const e of w.entries.slice(0, 2)) t.equal(t.label(r, e)?.endorsed, true, 'endorsed');
  t.axes(r, { authority: 'current' }); check(t, r, 'defaultCheck', true, 'endorsed');
}, { needs: ['verify', 'defaultCheck'] });
row('T7-050', 'entries under a removed key and none after', async (t) => {
  const { author, world: w } = start(); author.replaceKey(); const r = await t.report(evidence(w)); const l = t.label(r, w.head);
  t.equal(l?.authority, 'key-removed-since', 'authority'); t.equal(l?.endorsed, false, 'endorsed'); t.axes(r, { authority: 'historical', history: 'valid' }); check(t, r, 'defaultCheck', false, 'not endorsed');
}, { needs: ['verify', 'defaultCheck'] });
const editorThen = (after) => { const { author, world: w } = start(); const e = webvh(); w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }); const x = w.rename('x', { by: e, editor: true }); after({ author, w, e }); return { ev: evidence(w, { histories: [author, e] }), x }; };
row('T7-051', 'an editor’s removed key, endorsed by the author', async (t) => { const { ev, x } = editorThen(({ w, e }) => { e.replaceKey(); w.rename('author'); }); const r = await t.report(ev); t.equal(t.label(r, x)?.endorsed, true, 'endorsed'); check(t, r, 'defaultCheck', true, 'endorsed'); }, { needs: ['verify', 'defaultCheck'] });
row('T7-065', 'an editor deactivated, then endorsed by the author', async (t) => {
  const { ev, x } = editorThen(({ w, e }) => { e.deactivate(); w.rename('author'); }); const r = await t.report(ev); const l = t.label(r, x);
  t.equal(l?.authority, 'did-deactivated-since', 'authority'); t.equal(l?.endorsed, true, 'endorsed'); t.axes(r, { authority: 'current' }); check(t, r, 'defaultCheck', true, 'endorsed');
}, { needs: ['verify', 'defaultCheck'] });
row('T7-066', 'an editor or author deactivated, not endorsed', async (t) => {
  for (const [what, after] of [['editor deactivated', ({ e }) => e.deactivate()], ['author deactivated', ({ author, w }) => { author.deactivate(); w.rename('author'); }]]) {
    const { ev, x } = editorThen(after); const r = await t.report(ev); const l = t.label(r, x);
    t.equal(l?.authority, 'did-deactivated-since', `${what}: authority`); t.equal(l?.endorsed, false, `${what}: endorsed`); t.axes(r, { authority: 'historical' }, what); check(t, r, 'defaultCheck', false, what);
  }
}, { needs: ['verify', 'defaultCheck'] });
row('T7-054', 'a bundle with one version’s bytes missing', async (t) => {
  const { world: w } = start(); const [first] = w.resources.keys();
  const r = await t.report(bundleEvidence(w, bundle(w, { resources: [[...w.resources.values()][1]], manifest: { missing: [{ kind: 'resource', version: 1, digest: first, versionId: w.entries[0].versionId }], completeness: 'partial' } })));
  t.axes(r, { availability: 'partial', outcome: 'verified' }); check(t, r, 'defaultCheck', true, 'partial');
}, { needs: ['verify', 'defaultCheck'] });
row('T7-055', 'the transfer check with an unverifiable inscription', async (t) => {
  const s = editorSetup(); const { r } = await later(t, 'unverifiable', (a) => a.world.rename('y', { by: s.editor, editor: true }), 'unverifiable', { options: s.options });
  t.ok(r.bitcoin?.unverifiable?.length === 1, 'the inscription is not listed'); check(t, r, 'transferCheck', false, 'unverifiable'); check(t, r, 'defaultCheck', true, 'unverifiable');
}, { needs: ['verify', 'defaultCheck', 'transferCheck'] });
row('T7-056', 'the transfer check with a conflicting anchor', async (t) => {
  const a = anchored(); const sat = freshSat(); const e = a.world.anchorEntry(sat, { parent: a.world.entries[0], push: false }); a.chain.publish(a.world, sat, [a.world.entries[0], e]);
  const r = await t.report(a.chain.evidence(a.world)); t.ok(r.bitcoin?.conflictingAnchors?.length === 1, 'no conflicting anchor listed'); check(t, r, 'transferCheck', false, 'conflicting');
}, { needs: ['verify', 'transferCheck'] });
row('T7-058', 'a bundle with the signer’s history is self-contained', async (t) => { const { world: w } = start(); t.axes(await t.report(bundleEvidence(w, bundle(w))), { offline: 'self-contained', outcome: 'verified' }); });
row('T7-059', 'a did:btco author’s sat not read', async (t) => {
  const o = optionsByBtco(); const w = new World(o.author); const r = await t.report(bundleEvidence(w, bundle(w)));
  t.diagnostic(r, 'signer-sat-not-read', { kind: 'sat', id: o.author.did }, 'P9.35'); t.axes(r, { offline: 'needs-external' }); t.ok(r.axes.outcome !== 'verified', 'verified offline');
});
row('T7-060', 'the anchoring sat not read', async (t) => { const a = anchored(); const r = await t.report(bundleEvidence(a.world, bundle(a.world))); t.axes(r, { offline: 'needs-external' }); t.diagnostic(r, 'anchoring-sat-not-read', { kind: 'sat', id: btcoDid(a.sat) }, 'P7.14'); });
row('T7-069', 'an anchored Original with every sat, log and version', async (t) => { const a = anchored(); t.axes(await t.report(a.chain.evidence(a.world, { resources: [...a.world.resources.values()] })), { offline: 'self-contained', outcome: 'verified', availability: 'complete' }); });
row('T7-070', 'a supplied resource that does not match', async (t) => {
  // P14.25: a resource input is matched by its digest; a bundle file's path says which version it claims to be.
  const { world: w } = start(); const [d1] = w.resources.keys(); const all = [...w.resources.values()];
  const r = await t.report(bundleEvidence(w, bundle(w, { files: { [`resources/${d1}`]: utf8('something else') } })));
  t.ok(r.axes.availability !== 'complete', 'availability is complete'); t.diagnostic(r, 'resource-mismatch', { kind: 'resource', id: d1, versionId: w.entries[0].versionId }, 'P7.4'); t.axes(r, { offline: 'needs-external' });
});
const atDepth = (n, o) => { const a = anchored(o); return { ...a, tip: a.chain.tip(n - 1) }; };
row('T7-071', 'five confirmations', async (t) => { const a = atDepth(5); const r = await t.report(a.chain.evidence(a.world, { tip: a.tip })); t.diagnostic(r, 'insufficient-depth', { kind: 'inscription', id: a.ids[0] }, 'P7.22'); check(t, r, 'transferCheck', false, '5 confirmations'); check(t, r, 'defaultCheck', true, '5 confirmations'); }, { needs: ['verify', 'defaultCheck', 'transferCheck'] });
row('T7-072', 'six confirmations', async (t) => { const a = atDepth(6); const r = await t.report(a.chain.evidence(a.world, { tip: a.tip })); t.noDiagnostic(r, 'insufficient-depth'); check(t, r, 'transferCheck', true, '6 confirmations'); }, { needs: ['verify', 'transferCheck'] });
row('T7-073', 'a deep anchor and a shallow later publication', async (t) => {
  const a = anchored(); a.chain.height += 10; const e = a.world.rename('x'); const [id] = a.chain.publish(a.world, a.sat, [e]);
  const r = await t.report(a.chain.evidence(a.world, { tip: a.chain.tip(1) })); t.status(r, e, 'accepted'); t.diagnostic(r, 'insufficient-depth', { kind: 'inscription', id }, 'P7.22'); check(t, r, 'transferCheck', false, 'shallow');
}, { needs: ['verify', 'transferCheck'] });
row('T7-074', 'a sat moved one block ago', async (t) => {
  const a = anchored(); const moved = { address: 'bcrt1qnewholder', outpoint: `${'ab'.repeat(32)}:1` }; a.chain.holders.set(a.sat, moved);
  const r = await t.report(a.chain.evidence(a.world)); t.equal(r.bitcoin?.holder?.address, moved.address, 'holder'); t.noDiagnostic(r, 'insufficient-depth'); check(t, r, 'transferCheck', true, 'moved');
}, { needs: ['verify', 'transferCheck'] });
row('T7-075', 'a fork from entry 2', async (t) => {
  const { world: w } = start(); const h = w.head; const b = [...w.entries]; const x = w.rename('a', { parent: h, push: false }); const y = w.rename('b', { parent: h, push: false });
  const r = await t.report(evidence(w, { logs: [[...b, x], [...b, y]] })); t.axes(r, { state: 'conflict' }); t.equal(r.checkpoint, h.versionId, 'checkpoint');
});
row('T7-076', 'no log at all', async (t) => {
  const { world: w } = start(); const r = await t.report(evidence(w, { logs: [], histories: [], resources: [] }));
  t.axes(r, { binding: 'bound', state: 'none', outcome: 'incomplete' }); t.equal(r.diagnostics.map((d) => d.code), ['target-missing'], 'diagnostics'); t.diagnostic(r, 'target-missing', { kind: 'entry', id: w.did }, 'P3.2');
});
row('T7-077', 'several verifying logs of one signer', async (t) => {
  const { author, world: w } = start(); author.rotate({ ...author.keys, 'key-2': freshKey() });
  for (const order of [[1, 2], [2, 1]]) { const r = await t.report(evidence(w, { histories: order.map((n) => historyOf(author, n, { source: `log-of-${n}` })) })); const s = r.signers.find((x) => x.did === author.did); t.equal(s?.latestVersionId, author.versionId, 'the highest version'); t.equal(s?.source, 'log-of-2', 'its source'); }
  const other = forked(author, 1); const first = [author.versionId, other.versionId].sort()[0];
  const reports = []; for (const list of [[author, other], [other, author]]) reports.push(await t.report(evidence(w, { histories: list.map((s) => historyOf(s, undefined, { source: `log-of-${s.versionId.slice(0, 8)}` })) })));
  for (const r of reports) t.equal(r.signers.find((x) => x.did === author.did)?.latestVersionId, first, 'the first in code-point order'); t.ok(sameResult(...reports), 'input order changes the report');
});
row('T7-078', 'the warning of a newer version is not in the report', async (t) => {
  const a = anchored(); const before = await t.report(a.chain.evidence(a.world)); a.author.replaceKey(); const r = await t.report(a.chain.evidence(a.world));
  t.equal(r.diagnostics.map(({ code, rule, item }) => ({ code, rule, item })), before.diagnostics.map(({ code, rule, item }) => ({ code, rule, item })), 'diagnostics'); t.equal(Object.keys(r).sort(), Object.keys(before).sort(), 'members');
});
row('T7-079', 'a retained copy beside a truncated one', async (t) => {
  const author = webvh(); author.replaceKey(); const a = anchored({ author });
  const r = await t.report(a.chain.evidence(a.world, { histories: [historyOf(author, 1, { source: 'served' }), historyOf(author, 2, { source: 'retained', obtained: '2026-02-01T00:00:00Z' })] }));
  t.axes(r, { bitcoin: 'anchored', outcome: 'verified' }); const s = r.signers.find((x) => x.did === author.did); t.equal(s?.source, 'retained', 'source'); t.equal(s?.obtained, '2026-02-01T00:00:00Z', 'obtained');
});
row('T7-080', 'a deactivated Original passes the checks and says so', async (t) => {
  const { world: w } = start(); w.deactivate(); const off = await t.report(evidence(w)); t.axes(off, { lifecycle: 'deactivated' }); check(t, off, 'defaultCheck', true, 'off Bitcoin');
  const a = anchored(); const d = a.world.deactivate(); a.chain.publish(a.world, a.sat, [d]); const on = await t.report(a.chain.evidence(a.world)); t.axes(on, { lifecycle: 'deactivated', state: 'current' }); check(t, on, 'transferCheck', true, 'on Bitcoin');
}, { needs: ['verify', 'defaultCheck', 'transferCheck'] });
