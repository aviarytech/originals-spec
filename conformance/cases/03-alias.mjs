// Sections 3 and 9: aliases, the derived DID document, ordinary VH tools given
// an asset log, and what a report says of signers and of undecided claims.
import { row, World, Chain, BtcoSigner, webvh, vh, start, anchored, clone, jcs, utf8, digest, descriptor, evidence, logBytes, freshSat, btcoDid, hash64, grant } from './_kit.mjs';
import { bytesOf } from '../lib/vectors.mjs';

const vectorEntries = () => Buffer.from(bytesOf('anchor-absent/did.jsonl')).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const TEMPLATE = (e) => ({
  '@context': ['https://www.w3.org/ns/did/v1'], id: e.state.id, controller: e.state.author.did,
  ...(e.state.asset.aliases.length ? { alsoKnownAs: e.state.asset.aliases } : {}),
  service: [{ id: `${e.state.id}#files`, type: 'OriginalsFiles', serviceEndpoint: (({ mediaType, size, digest: d }) => ({ mediaType, size, digest: d }))(e.state.asset.resource) }],
});
/** An Original and a did:webvh, each listing the other unless told not to. */
const aliased = ({ points = true, lists = true } = {}) => {
  const { author, world } = start(); const alias = webvh();
  if (points) alias.append(alias.document(alias.location, alias.keys, { alsoKnownAs: [world.did] }));
  if (lists) world.entry((s) => { s.asset.aliases = [alias.did]; });
  return { author, world, alias };
};
const alias = (id, title, run) => row(id, title, run, { needs: ['verify', 'checkAlias'] });
const confirmed = async (t, { world, alias: a }, expected, what, log = a.log()) => { const r = await t.adapter.checkAlias(log, world.did, world.head); t.ok(!!r.confirmed === expected, `${what}: the alias is ${r.confirmed ? '' : 'not '}confirmed`); return r; };

alias('T3-003', 'the did:webvh points, the Original does not list it', async (t) => { await confirmed(t, aliased(), true, 'both directions'); await confirmed(t, aliased({ lists: false }), false, 'one direction'); });
alias('T3-004', 'the Original lists it, the did:webvh points elsewhere', async (t) => {
  const c = aliased({ points: false }); c.alias.append(c.alias.document(c.alias.location, c.alias.keys, { alsoKnownAs: [new World(webvh()).did] })); await confirmed(t, c, false, 'pointing at another Original');
  const r = await t.report(evidence(c.world)); t.verified(r, 'the did:og itself'); t.equal(r.checkpoint, c.world.head.versionId, 'checkpoint');
});
alias('T3-011', 'the alias stops pointing at the Original', async (t) => {
  const c = aliased(); await confirmed(t, c, true, 'before'); const before = await t.report(evidence(c.world));
  c.alias.append(c.alias.document(c.alias.location, c.alias.keys)); await confirmed(t, c, false, 'after'); const after = await t.report(evidence(c.world));
  t.equal([after.original, after.checkpoint, after.axes], [before.original, before.checkpoint, before.axes], 'the Original’s own result');
});
alias('T3-012', 'an alias with evidence that verifies, and with evidence that does not', async (t) => {
  const c = aliased(); await confirmed(t, c, true, 'a valid log'); await confirmed(t, c, false, 'a log with a changed entry', c.alias.log().replace('"assertionMethod":[', '"assertionMethod":["did:example:x",')); await confirmed(t, c, false, 'a log without its genesis', c.alias.log().split('\n').slice(1).join('\n'));
  const a = anchored(); const r = await t.report(a.chain.evidence(a.world)); t.equal([r.original, r.bitcoin?.sat], [a.world.did, btcoDid(a.sat)], 'the did:btco alias of an anchored Original');
});
row('T3-007', 'an asset log given to ordinary VH tools', async (t) => {
  const { world: w } = start(); const r = await t.adapter.genericLog(Buffer.from(logBytes(w.entries)).toString('utf8')); t.equal(r, { log: 'refused', resolved: 'refused' }, 'a did:og log'); t.equal(w.entries[0].parameters.updateKeys, [], 'updateKeys');
  t.equal((await t.adapter.genericLog(vh().log())).resolved, 'accepted', 'a did:vh log, for comparison');
}, { needs: ['genericLog'] });
row('T14-090', 'the hash chain from an ordinary VH library', async (t) => {
  const { world: w } = start(); const bare = ({ proof, ...e }, before) => ({ ...e, versionId: before });
  const r = await t.adapter.genericHashes(w.prelim, w.entries.map((e, i) => bare(e, i ? w.entries[i - 1].versionId : w.scid)));
  t.equal(r.scid, w.scid, 'the SCID'); t.equal(r.hashes.map((h, i) => `${i + 1}-${h}`), w.entries.map((e) => e.versionId), 'the entry hashes');
}, { needs: ['genericHashes'] });

row('T14-005', 'the document of an entry that names a preview', async (t) => {
  const bytes = utf8('small'); const w = new World(webvh()); const sat = freshSat(); const e = w.anchorEntry(sat, { body: 'preview', preview: descriptor(bytes, 'image/webp'), push: false }), plain = w.anchorEntry(sat, { push: false });
  t.equal(await t.adapter.derive(e), await t.adapter.derive(plain), 'with and without the preview'); t.ok(!JSON.stringify(await t.adapter.derive(e)).includes(digest(bytes)), 'the preview is in the document');
}, { needs: ['derive'] });
row('T14-017', 'the derived document against the template', async (t) => {
  const { world: w } = start(); const editor = webvh(); w.entry((s) => { s.asset.editors = [grant(editor)]; s.asset.metadata = { note: 'x' }; }); w.anchorEntry(freshSat());
  for (const e of [...w.entries, ...vectorEntries()]) t.equal(await t.adapter.derive(e), TEMPLATE(e), `version ${e.versionId.split('-')[0]}`);
}, { needs: ['derive'] });

/** The freshness a report gives one signer; nothing says it is established. */
const notFresh = (t, r, signer, what) => { const s = r.signers.find((x) => x.did === signer.did); t.ok(!!s, `${what}: the signer is not listed`); t.equal(s?.freshness, 'not-established', `${what}: freshness`); t.ok(r.axes.state !== 'current', `${what}: state is current`); };
row('T5-041', 'a moved author whose latest entry is an editor’s', async (t) => {
  const { author, world: w } = start(); const editor = webvh(); w.entry((s) => { s.asset.editors = [grant(editor, { name: true })]; }); const old = author.log(); author.move('new-home.example'); w.rename('by an editor', { by: editor, editor: true });
  const r = await t.report(evidence(w, { histories: [{ did: author.did, log: old }, editor] })); t.verified(r); t.equal(r.checkpoint, w.head.versionId, 'checkpoint'); notFresh(t, r, author, 'only the log from before the move');
});
row('T7-019', 'a signer’s log whose latest version names another location', async (t) => {
  const { author, world: w } = start(); author.move('elsewhere.example'); const r = await t.report(evidence(w)); t.verified(r); notFresh(t, r, author, 'a log from the old location');
});

row('T9-003', 'a served snapshot mixing two checkpoints', async (t) => {
  const { world: w } = start(); const mixed = clone(w.entries); mixed[1].state.asset.resource = clone(mixed[0].state.asset.resource);
  const set = evidence(w, { logs: [mixed], checkpoint: w.head.versionId }); const r = await t.report(set); t.ok(t.label(r, w.head)?.status !== 'accepted', 'the mixed entry is accepted'); t.ok(t.adapter.defaultCheck(r) === false, 'the default check passes');
  const other = evidence(w, { resources: [w.resources.get(w.entries[0].state.asset.resource.digest)] }); const s = await t.report(other); t.ok(s.axes.availability !== 'complete', 'the first version’s bytes are taken as the second’s');
}, { needs: ['verify', 'defaultCheck'] });
/** A read one block before the last inscription, which the index has seen but not in a block: 0 confirmations. */
const observed = (a) => { const all = a.chain.sats.get(a.sat); const tip = { ...a.chain.tip(0), height: a.chain.height - 1 }; return { tip, reads: { [a.sat]: { change: (r) => ({ ...r, inscriptions: all.map(({ envelope, ...x }) => ({ ...x, confirmations: tip.height - x.height + 1 })) }) } } }; };
row('T9-033', 'an inscription with no confirmations', async (t) => {
  const a = anchored(); const r = await t.report(a.chain.evidence(a.world, observed(a))); t.ok(r.axes.bitcoin !== 'anchored', 'anchored with no confirmation'); t.ok(t.label(r, a.world.head)?.status !== 'accepted', 'its entry is accepted'); t.noDiagnostic(r, 'input-unusable');
  const x = a.world.rename('later'); a.chain.publish(a.world, a.sat, [x]); const s = await t.report(a.chain.evidence(a.world, observed(a))); t.axes(s, { bitcoin: 'anchored', state: 'current' }); t.ok(t.label(s, x)?.status !== 'accepted', 'a later one is accepted'); t.ok(s.checkpoint !== x.versionId, 'it is the checkpoint');
});
row('T9-039', 'a writer’s own check before publishing', async (t) => {
  const w = new World(webvh()); w.edit('v2'); w.anchorEntry(freshSat()); const r = await t.adapter.localCopy(evidence(w));
  for (const e of w.entries) t.status(r, e, 'accepted'); t.equal(r.checkpoint, w.head.versionId, 'checkpoint'); t.ok(r.axes.state !== 'current', 'state is current'); t.ok(r.axes.bitcoin !== 'anchored', 'reported as anchored');
  const bad = clone(w.entries); bad[1].state.asset.name = 'Changed'; const s = await t.adapter.localCopy(evidence(w, { logs: [bad] })); t.ok(t.label(s, w.entries[1])?.status !== 'accepted', 'a changed entry is accepted');
}, { needs: ['localCopy'] });
row('T9-076', 'an earlier publication naming a version Bitcoin does not show', async (t) => {
  const chain = new Chain(), b = new BtcoSigner(chain); b.inscribe(); const author = webvh(), w = new World(author); const [x, y] = [freshSat(), freshSat()]; w.entry((s) => { s.asset.editors = [grant(b, { name: true })]; }); const base = [...w.entries];
  const m = w.rename('by b', { by: b, editor: true, ref: b.ref(undefined, `${hash64('no such inscription')}i0`), push: false }); const ey = w.anchorEntry(y, { parent: m, push: false }), ex = w.anchorEntry(x, { push: false });
  chain.publish(w, y, [...base, m, ey]); chain.publish(w, x, [...base, ex]); w.entries.push(ex);
  const r = await t.report(chain.evidence(w, { tip: chain.tip(5) })); t.axes(r, { bitcoin: 'anchored', outcome: 'verified' }); t.equal([r.bitcoin?.sat, r.bitcoin?.undecidedEarlierAnchors, r.bitcoin?.conflictingAnchors], [btcoDid(x), [], []], 'the anchor');
});
row('T9-151', 'no signer log supplied, and no opt-in', async (t) => {
  const a = anchored(); const real = globalThis.fetch; let asked = 0; globalThis.fetch = async () => { asked++; throw new Error('no network'); };
  try { const r = await t.report(a.chain.evidence(a.world, { histories: [] })); t.axes(r, { identity: 'incomplete' }); t.diagnostic(r, 'signer-history-missing', { kind: 'signer', id: a.author.did }, 'P5.6'); } finally { globalThis.fetch = real; }
  t.equal(asked, 0, 'requests made');
});
/** Y, which an editor signed and nothing here decides, and X, the anchor, in either order. */
const claims = (yFirst) => {
  const editor = webvh(), chain = new Chain(), w = new World(webvh()); const [x, y] = [freshSat(), freshSat()]; w.entry((s) => { s.asset.editors = [grant(editor, { name: true })]; }); const base = [...w.entries];
  const ex = w.anchorEntry(x, { push: false }), m = w.rename('m', { by: editor, editor: true, push: false }), ey = w.anchorEntry(y, { parent: m, push: false }); let id;
  const steps = [() => { [id] = chain.publish(w, y, [...base, m, ey]); }, () => chain.publish(w, x, [...base, ex])]; for (const s of yFirst ? steps : steps.reverse()) s(); w.entries.push(ex);
  return { w, set: chain.evidence(w, { tip: chain.tip(8) }), id };
};
row('T9-153', 'an undecided earlier claim shown to a person', async (t) => {
  const first = claims(true), r = await t.report(first.set); t.equal(r.bitcoin?.undecidedEarlierAnchors?.length, 1, 'undecided earlier anchors'); t.ok((await t.adapter.warnings(r)).some((x) => x.includes(first.id)), 'no warning names the inscription'); t.ok(t.adapter.transferCheck(r) === false, 'the transfer check passes');
  const later = claims(false), s = await t.report(later.set); t.equal([s.bitcoin?.undecidedEarlierAnchors, await t.adapter.warnings(s)], [[], []], 'a later claim'); t.ok(t.adapter.transferCheck(s) === true, 'a later claim fails the transfer check');
}, { needs: ['verify', 'warnings', 'transferCheck'] });
row('T14-095', 'two reports that differ in a reason', async (t) => {
  const { world: w } = start(); const r = await t.report(evidence(w, { histories: [] })); t.ok(r.diagnostics.length > 0, 'the case has no diagnostic'); const x = clone(r), y = clone(r); x.diagnostics[0].reason = 'said another way'; y.diagnostics[0].rule = 'P1.1';
  t.ok(t.adapter.sameReport(r, x) === true, 'a different reason makes a different report'); t.ok(t.adapter.sameReport(r, y) === false, 'a different rule is not seen');
}, { needs: ['verify', 'sameReport'] });
