// Verifies vectors/og-1.0-draft.3/ without using the generator's code:
// SCIDs, entry hashes, proofs, digests, the ZIP layout, CBOR metadata and ord
// envelopes are all re-derived here, and the did:webvh logs are verified with
// didwebvh-ts, an independent did:webvh implementation.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDIDFromLog } from 'didwebvh-ts';
import { checkBtcoLookupCoexistence } from './check-btco-lookup.mjs';
import { checkHostedRetiredKey } from './check-hosted-retired-key.mjs';
import {
  ASSET_OPT, ASSET_REQ, J, STATE, bytesEq, checkChain, checkOgLog, checkBundle, checkWebvh, webvhVersions, findMethod, listsAssertion, counts, decodeCbor, decodeMultikey, eq, multihash, ok, parseEnvelope, parseLines, readZip, resourceDigest, sha, stats, td, te, verifyProof,
} from './verify-lib.mjs';
import { CODES, TRANSFER_DEPTH, anchorAbsentReport, canonicalLog, defaultCheck, holderFromOrdOutput, lifecycleAt, offChainReport, sameReport, satReadProblems, signerSatsWithHolder, transferCheck, unreadInscriptions, unsupportedReport } from './report-lib.mjs';
// Whole-report comparison (P14.25): equal as JSON values, ignoring each diagnostic's reason.
const sameAs = (derived, expected, msg) => ok(sameReport(derived, expected), `${msg}: ${JSON.stringify(derived)} != ${JSON.stringify(expected)}`);
// P14.25 shape: diagnostics; no manifest-style missing or dependencies, and no
// change records, since no earlier report is an input (P7.17).
const shape = (r, label) => {
  ok(!('missing' in r) && !('dependencies' in r) && !('changes' in r) && Array.isArray(r.diagnostics), `${label}: report has diagnostics, and no missing, dependencies or changes (P14.25)`);
  for (const d of r.diagnostics ?? []) eq(Object.keys(d).sort(), ['code', 'item', 'reason', 'rule'], `${label}: diagnostic members`), ok(CODES.includes(d.code), `${label}: diagnostic code ${d.code} is in the closed list`);
};
const noPrior = (ev, label) => ok(!('prior' in ev) && !ev.inputs.some((x) => x.kind === 'prior-result'), `${label}: the evidence set has no prior result (P7.17)`);
import { computeReport, legacySignersAllowed } from '../regtest/report.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'og-1.0-draft.3');
const read = (p) => new Uint8Array(readFileSync(join(ROOT, p)));
const readJSON = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

{
  const base = 'relative-ids-rotated';
  const bytes = read(`${base}/resources/v1.md`);
  await checkHostedRetiredKey({
    evidenceSet: readJSON(`${base}/evidence-set.json`),
    log: parseLines(read(`${base}/did.jsonl`), 'retired-key fixture asset log'),
    signerLog: parseLines(read(`${base}/author/did.jsonl`), 'retired-key fixture signer log'),
    resources: { [resourceDigest(bytes)]: bytes },
  });
}


// ======================= run =======================
const authorEntries = parseLines(read('local/author/did.jsonl'), 'author log');
const authorDoc = await checkWebvh(authorEntries, 'author did:webvh');
const authorVersions = await webvhVersions(authorEntries, 'author did:webvh');
ok(authorDoc.verificationMethod[0].publicKeyMultibase !== authorEntries[0].parameters.updateKeys[0], 'author: signing key is not an updateKey (P5.3)');

// local
const v1 = read('local/resources/v1.md'), v2 = read('local/resources/v2.md');
const resources = { [resourceDigest(v1)]: v1, [resourceDigest(v2)]: v2 };
const localLog = parseLines(read('local/asset/did.jsonl'), 'local asset log');
const { did: OG } = checkOgLog(localLog, authorVersions, resources, 'local');
const zipBytes = read('local/bundle/bundle.zip');
const zfiles = readZip(zipBytes);
const lp = checkBundle(zfiles, OG, 'local bundle');
// T14-109: the same valid signed material in the retired container format
// does not supply evidence; failure occurs at the manifest boundary.
const { ['originals-bundle.json']: currentManifest, ...legacyFiles } = zfiles;
legacyFiles['originals-evidence.json'] = J({ ...JSON.parse(td.decode(currentManifest)), format: 'originals-evidence/0.1' });
assert.throws(() => checkBundle(legacyFiles, OG, 'legacy ZIP'), /missing originals-bundle\.json/);
ok(true, 'T14-109: retired manifest name is rejected before reading the log');
ok(bytesEq(zfiles['asset/did.jsonl'], read('local/asset/did.jsonl')), 'local: bundle log equals asset/did.jsonl');
ok(bytesEq(zfiles['originals-bundle.json'], read('local/bundle/originals-bundle.json')), 'local: manifest file equals the bundled one');
eq(lp.authorLog, authorEntries, 'local: bundled author log');
const lr = readJSON('local/expected-report.json');
const lev = readJSON('local/evidence-set.json');
ok(lev.inputs[0].digest === resourceDigest(zipBytes), 'local: evidence-set digest of the bundle');
{
  // The whole report, derived from the evidence set alone: the bundle's log,
  // its author history and the resource bytes it carries (P7.17, P14.25).
  const pkgResources = Object.fromEntries(Object.entries(zfiles).filter(([k]) => k.startsWith('resources/')).map(([k, v]) => [k.slice('resources/'.length), v]));
  const derived = await offChainReport({ evidenceSet: lev, log: lp.log, authorLog: lp.authorLog, resources: pkgResources });
  sameAs(derived, lr, 'local report: whole report derived from the evidence set (P14.25)'); shape(lr, 'local report');
  ok(lr.checkpoint === lp.manifest.checkpoint, 'local report: checkpoint is the manifest checkpoint');
}
ok(canonicalLog(localLog) === td.decode(read('local/asset/did.jsonl')), 'local: asset log lines are their canonical form, JCS plus LF (P14.2, P14.3)');

// hosted
const served = (p) => read(`hosted/served/${p}`);
const aliasEntries = parseLines(served('did.jsonl'), 'alias log');
const aliasDoc = await checkWebvh(aliasEntries, 'alias did:webvh');
ok(aliasDoc.alsoKnownAs?.includes(OG), 'alias: DID document lists the did:og (P3.6)');
const walk = (d) => readdirSync(d).flatMap((n) => statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]);
const servedBundle = Object.fromEntries(walk(join(ROOT, 'hosted/served/originals')).map((p) => [relative(join(ROOT, 'hosted/served/originals'), p), new Uint8Array(readFileSync(p))]));
const hp = checkBundle(servedBundle, OG, 'hosted bundle');
checkOgLog(hp.log, authorVersions, resources, 'hosted');
ok(hp.log[2].state.asset.aliases.includes(aliasDoc.id), 'hosted: entry 3 lists the alias, completing P3.6');
{
  const layout = readJSON('hosted/layout.json');
  const versionId = aliasEntries.at(-1).versionId;
  const exact = await resolveDIDFromLog(aliasEntries, { versionId });
  ok(!exact.didResolutionMetadata?.error && exact.didDocument?.id === layout.alias
    && exact.didDocumentMetadata?.versionId === versionId,
    'hosted: exact WebVH resolution returns the alias DID and its version (T3-014)');
  const originalCheckpoint = hp.manifest.checkpoint;
  const originalEntry = hp.log.find((e) => e.versionId === originalCheckpoint);
  ok(exact.didDocument?.alsoKnownAs?.includes(OG) && originalEntry?.state.id === OG
    && originalEntry.state.asset.aliases.includes(layout.alias),
    'hosted: separate Originals lookup binds the two verified identifiers (T3-014)');
  const wrong = await resolveDIDFromLog(aliasEntries, { versionId: originalCheckpoint });
  ok(!!wrong.didResolutionMetadata?.error && !wrong.didDocument,
    'hosted: an Original checkpoint cannot substitute for a WebVH version (T3-016)');
}
const ex = readJSON('hosted/exchanges.json');
const reqEntry = (k) => JSON.parse(ex.exchanges[k].request.entry);
let head = ex.initialHead;
ok(hp.log[1].versionId === head, 'hosted: initial head is entry 2');
{
  const e3 = reqEntry(0), stale = reqEntry(1);
  // Parent of an entry = predecessor versionId: recompute from its hash input.
  const parentOk = (e, parent) => { const { proof, ...x } = e; return multihash(J({ ...x, versionId: parent })) === e.versionId.split('-')[1]; };
  ok(parentOk(e3, head) && ex.exchanges[0].response.result === 'accepted', 'hosted: entry 3 extends the head and is accepted');
  checkOgLog([...hp.log.slice(0, 2), stale], authorVersions, resources, 'hosted stale candidate');
  head = e3.versionId;
  ok(parentOk(stale, ex.initialHead) && !parentOk(stale, head) && ex.exchanges[1].response.result === 'stale-parent' && ex.exchanges[1].response.head === head, 'hosted: stale candidate refused with the head');
  ok(ex.exchanges[2].request.entry === ex.exchanges[0].request.entry && ex.exchanges[2].response.result === 'already-accepted', 'hosted: byte-identical resubmission already accepted');
  ok(ex.exchanges[0].request.entry === td.decode(served('originals/asset/did.jsonl')).split('\n')[2] + '\n', 'hosted: served log holds the accepted entry');
}

// bitcoin
const chain = readJSON('bitcoin/chain.json');
ok(chain.synthetic === true && chain.network === 'regtest', 'bitcoin: synthetic regtest fixture');
// The index reads are in the evidence set, as a sat-read input (P14.25; T14-102):
// the fixture holds only where each envelope's bytes are.
ok(chain.inscriptions.every((x) => Object.keys(x).sort().join() === 'envelope,id') && !('holder' in chain) && !('tip' in chain), 'bitcoin: chain.json holds no index reads, only envelope locations (T14-102)');
const bev = readJSON('bitcoin/evidence-set.json');
const bsrInput = bev.inputs.find((x) => x.kind === 'sat-read');
const bsrBytes = read(bsrInput.source);
const bsr = JSON.parse(td.decode(bsrBytes));
eq(satReadProblems(bsr, bev.network, bev.tip), [], 'bitcoin: sat-read input has the P14.25 form');
eq(bev.inputs.filter((x) => x.kind === 'inscription').map((x) => x.source), bsr.inscriptions.map((x) => `index:${x.id}`), 'bitcoin: one inscription input per inscription the sat-read lists, in chain order');
const envOf = Object.fromEntries(chain.inscriptions.map((x) => [x.id, read(`bitcoin/${x.envelope}`)]));
// The author's did:webvh log, resolved from its host (P9.33, P8.5): a
// signer-history input with its source and the time obtained (P7.17).
const resolved = readJSON('bitcoin/resolved.json');
const bHistories = bev.signerHistories.map((h) => {
  const bytes = read(`bitcoin/${resolved.responses.find((r) => r.source === h.source).file}`);
  ok(bev.inputs.some((x) => x.kind === 'signer-history' && x.source === h.source && x.digest === resourceDigest(bytes)), `bitcoin: ${h.source} is a signer-history input with its digest`);
  return { ...h, bytes };
});
ok(bHistories.length === 1 && /^https:\/\//.test(bHistories[0].source) && typeof bHistories[0].obtained === 'string', 'bitcoin: the author log is resolved, with its URL and the time obtained (P9.33, P7.17)');
await checkBtcoLookupCoexistence(bHistories[0]);
// The verifier's evidence, from evidence-set inputs only. A different tip
// re-derives each inscription's confirmations, as P14.25 fixes them.
const btcEvidence = ({ tip = bev.tip, envelopes = envOf, signerHistories = bHistories } = {}) => {
  let bytes = bsrBytes;
  if (tip !== bev.tip) bytes = te.encode(JSON.stringify({ ...bsr, tip, inscriptions: bsr.inscriptions.map((x) => ({ ...x, confirmations: tip.height - x.height + 1 })) }));
  return {
    network: bev.network, tip, depth: bev.depth, satRead: { source: bsrInput.source, bytes },
    inscriptions: bsr.inscriptions.map((x) => ({ id: x.id, envelope: envelopes[x.id], metaprotocol: 'og', contentType: parseEnvelope(envelopes[x.id]).contentType })),
    signerHistories,
  };
};
{
  // T14-099: confirmations that disagree with the tip make the read unusable.
  const bad = { ...bsr, inscriptions: bsr.inscriptions.map((x, k) => (k ? x : { ...x, confirmations: x.confirmations + 1 })) };
  ok(satReadProblems(bad, bev.network, bev.tip).some((q) => q.includes('confirmations')), 'sat-read: wrong confirmations are caught (T14-099)');
  ok(satReadProblems({ ...bsr, extra: 1 }, bev.network, bev.tip).length > 0, 'sat-read: an extra member is caught (P14.25)');
  ok(satReadProblems(bsr, 'mainnet', bev.tip).length > 0, 'sat-read: another network is caught (P14.25)');
  // T14-100: a listed inscription with no inscription input is unread.
  eq(unreadInscriptions(bsr, new Set([bsr.inscriptions[0].id])), [bsr.inscriptions[1].id], 'sat-read: a listed inscription with no envelope input is unread (T14-100)');
}
const parts = chain.inscriptions.map((x) => parseEnvelope(read(`bitcoin/${x.envelope}`)));
parts.forEach((p, k) => {
  eq(p.metadata.part, [k + 1, parts.length], `bitcoin part ${k + 1}: part member`);
  ok(p.metadataBytes + (p.body?.length ?? 0) <= 350000, `bitcoin part ${k + 1}: metadata and body ≤ 350,000 bytes`);
  ok(bytesEq(read(`bitcoin/inscriptions/part-${k + 1}.metadata.cbor`), p.metadataRaw), `bitcoin part ${k + 1}: metadata file equals the envelope's tag-5 pushes`);
});
ok(parts[0].body === null && parts[0].contentType === null, 'bitcoin: only the final part has a body or content type (P9.32)');
const inscribed = parts.flatMap((p) => p.metadata.entries);
checkOgLog(inscribed, authorVersions, resources, 'bitcoin');
const last = inscribed[inscribed.length - 1];
ok(last.state.asset.body === 'full' && parts[1].contentType === last.state.asset.resource.mediaType, 'bitcoin: body mode full and content type (P9.17)');
ok(resourceDigest(parts[1].body) === last.state.asset.resource.digest, 'bitcoin: body is the exact resource version');
ok(inscribed.findIndex((e) => e.state.asset.aliases.some((a) => a.startsWith('did:btco:'))) === inscribed.length - 1, 'bitcoin: anchoring entry is the last of the anchoring publication');
ok(last.state.asset.aliases.includes(`did:btco:reg:${bsr.sat}`), 'bitcoin: anchoring alias names the sat');
ok(parts.every((p) => Object.keys(p.metadata).every((k) => k === 'entries' || k === 'part')), 'bitcoin: metadata is {entries, part}, with no signers member (P14.12, D22)');
const resolvedLog = parseLines(bHistories[0].bytes, 'resolved author log');
ok(bHistories[0].did === last.state.author.did, 'bitcoin: the resolved log is the author\'s (P9.33)');
await checkWebvh(resolvedLog, 'resolved author log');
ok(resolvedLog.some((e) => e.versionId === last.state.author.versionId), 'bitcoin: the resolved author log holds the named version (P5.3, P9.33)');
const total = parts.reduce((n, p) => n + p.metadataBytes, 0);
ok(total + parts[1].body.length > 350000, 'bitcoin: one inscription would exceed 350,000 bytes, so parts are justified');
const br = readJSON('bitcoin/expected-report.json');
ok(br.evidence.inputs[0].kind === 'sat-read' && br.evidence.inputs[0].digest === resourceDigest(bsrBytes), 'bitcoin report: sat-read input digest');
chain.inscriptions.forEach((x, k) => ok(br.evidence.inputs[k + 1].digest === resourceDigest(read(`bitcoin/${x.envelope}`)), `bitcoin report: input digest ${k + 1}`));
{
  // The whole report, derived from the evidence set's inputs only (P9.18,
  // P14.25; T14-102), with the same verifier the regtest gate runs against ord.
  const derived = await computeReport(btcEvidence());
  eq(derived.evidence, { inputs: bev.inputs, network: bev.network, tip: bev.tip, depth: bev.depth }, 'bitcoin report: evidence matches the evidence set');
  sameAs(derived, br, 'bitcoin report: whole report derived from the evidence set (P14.25)'); shape(br, 'bitcoin report'); noPrior(bev, 'bitcoin');
  ok(defaultCheck(br) && transferCheck(br), 'bitcoin report: default and transfer checks pass at 9 confirmations (P7.22)');
}

// Transfer depth (P7.22, P14.13; T7-071, T7-072): the same reads at a tip that
// gives the publication 5, then 6, confirmations. Derived only, not a vector.
{
  const finalBlock = bsr.inscriptions[bsr.inscriptions.length - 1].height;
  const at = async (confs) => computeReport(btcEvidence({ tip: { height: finalBlock + confs - 1, hash: bev.tip.hash } }));
  const shallow = await at(TRANSFER_DEPTH - 1);
  const deep = shallow.diagnostics.filter((d) => d.code === 'insufficient-depth');
  ok(deep.length === 1 && deep[0].item.kind === 'inscription' && deep[0].item.id === bsr.inscriptions[0].id && deep[0].rule === 'P7.22', 'depth: 5 confirmations give one insufficient-depth diagnostic naming the first inscription (T7-071)');
  ok(defaultCheck(shallow) && !transferCheck(shallow), 'depth: at 5 confirmations the default check passes and the transfer check fails (T7-071)');
  const enough = await at(TRANSFER_DEPTH);
  ok(!enough.diagnostics.some((d) => d.code === 'insufficient-depth') && transferCheck(enough), 'depth: at exactly 6 confirmations the transfer check passes (T7-072)');
  shape(shallow, 'depth report');
}

// Holder outpoint and undecided earlier anchors (P14.25, P9.16, P7.22; D24).
{
  eq(Object.keys(br.bitcoin).sort(), ['conflictingAnchors', 'holder', 'sat', 'undecidedEarlierAnchors', 'unverifiable', 'waiting'], 'bitcoin report: bitcoin members (P14.25)');
  eq(Object.keys(br.bitcoin.holder).sort(), ['address', 'outpoint', 'uniqueness'], 'bitcoin report: holder members (P14.25)');
  ok(br.bitcoin.holder.outpoint === bsr.holder.outpoint, 'bitcoin report: the holder outpoint is the sat-read\'s (T14-108)');
  ok(satReadProblems({ ...bsr, holder: { address: bsr.holder.address } }, bev.network, bev.tip).some((q) => q.includes('outpoint')), 'sat-read: a holder with no outpoint is caught (T14-108)');
  for (const bad of [bsr.holder.outpoint.toUpperCase(), bsr.holder.outpoint.replace(/:0$/, ':01'), bsr.holder.outpoint.slice(2), bsr.holder.outpoint + '\n', bsr.holder.outpoint.replace(/:0$/, ':4294967296'), `${'0'.repeat(64)}:0`])
    ok(satReadProblems({ ...bsr, holder: { ...bsr.holder, outpoint: bad } }, bev.network, bev.tip).length > 0, `sat-read: outpoint ${bad.slice(-8)} is caught (T14-108)`);
  const withHolder = (holder) => {
    const evidence = btcEvidence();
    return computeReport({ ...evidence, satRead: { ...evidence.satRead, bytes: te.encode(JSON.stringify({ ...bsr, holder })) } });
  };
  const id = bsr.inscriptions.at(-1).id;
  const outpoint = bsr.holder.outpoint;
  const indexedOutput = { address: null, outpoint, spent: false, inscriptions: [id], sat_ranges: [[bsr.sat, bsr.sat + 1]] };
  const indexedHolder = holderFromOrdOutput(outpoint, id, bsr.sat, indexedOutput);
  eq(indexedHolder, { address: null, outpoint }, 'ord holder: a corroborated unspent outpoint survives an undecoded address');
  eq(holderFromOrdOutput(outpoint, id, bsr.sat, { ...indexedOutput, spent: true }), null, 'ord holder: spent output is not a current holder');
  eq(holderFromOrdOutput(outpoint, id, bsr.sat, { ...indexedOutput, inscriptions: [] }), null, 'ord holder: an uncorroborated inscription is not a current holder');
  eq(holderFromOrdOutput(outpoint, id, bsr.sat, { ...indexedOutput, sat_ranges: [[bsr.sat - 1, bsr.sat]] }), null, 'ord holder: sat-range end is exclusive');
  const undecoded = await withHolder(indexedHolder);
  eq(undecoded.bitcoin.holder, { ...br.bitcoin.holder, address: null }, 'holder: undecoded address preserves the validated outpoint (T14-108 b)');
  const unestablished = await withHolder(null);
  eq(unestablished.bitcoin.holder, { ...br.bitcoin.holder, address: null, outpoint: null }, 'holder: no current output yields null address and outpoint (T14-108 c)');
  ok(defaultCheck(undecoded) && transferCheck(undecoded), 'holder: undecoded address does not fail either publication-history check (T14-108 b)');
  ok(defaultCheck(unestablished) && transferCheck(unestablished), 'holder: unknown output does not fail either publication-history check (T14-108 c)');
  // T9-155: an earlier claim on sat Y whose named author version no log holds.
  const author = br.signers[0];
  const y = {
    inscription: `${'7'.repeat(64)}i0`, sat: 'did:btco:reg:5000000000',
    missing: [{ kind: 'signer', id: author.did, versionId: `2-${'Q'.repeat(46)}` }],
  };
  const clouded = { ...br, bitcoin: { ...br.bitcoin, undecidedEarlierAnchors: [y] } };
  ok(defaultCheck(clouded) && !transferCheck(clouded), 'undecided earlier anchor: the default check passes and the transfer check fails (T9-145, T9-155)');
  ok(!clouded.diagnostics.some((d) => d.item.id === y.inscription), 'undecided earlier anchor: no diagnostic for it (T9-145)');
}
// A did:btco signer's sat in the anchoring sat's output (P5.13; T5-064).
{
  const signer = 'did:btco:reg:6000000000';
  const read = (outpoint) => ({ ...bsr, sat: 6000000000, inscriptions: [], holder: { address: bsr.holder.address, outpoint } });
  const shared = signerSatsWithHolder(bsr, [{ did: signer, read: read(bsr.holder.outpoint) }]);
  ok(shared.length === 1 && shared[0].code === 'signer-sat-with-holder' && shared[0].rule === 'P5.13' && shared[0].item.kind === 'sat' && shared[0].item.id === signer, 'shared output: one signer-sat-with-holder diagnostic naming the DID (T5-064 a)');
  ok(CODES.includes('signer-sat-with-holder'), 'shared output: the code is in the closed list (P14.25)');
  const flagged = { ...br, diagnostics: [...br.diagnostics, ...shared] };
  ok(defaultCheck(flagged) && transferCheck(flagged), 'shared output: neither check fails on it (T5-064 a, P7.22)');
  eq(signerSatsWithHolder(bsr, [{ did: signer, read: read(bsr.holder.outpoint.replace(/:0$/, ':1')) }]), [], 'shared output: the same address in another output is not flagged (T5-064 b)');
}

// CBOR member order (P14.12; T14-097, T14-098): the vector's envelopes are a
// fixed read fixture; equivalent metadata with map members in other orders is
// re-encoded here, independently of the generator, and must decode to the
// same entries and give the same report, apart from the inputs' digests.
{
  const head = (major, n) => n < 24 ? [(major << 5) | n] : n < 0x100 ? [(major << 5) | 24, n] : n < 0x10000 ? [(major << 5) | 25, n >> 8, n & 0xff] : [(major << 5) | 26, (n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  const enc = (v, order) => {
    if (v === null) return [0xf6]; if (v === true) return [0xf5]; if (v === false) return [0xf4];
    if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
    if (typeof v === 'string') { const b = [...te.encode(v)]; return [...head(3, b.length), ...b]; }
    if (Array.isArray(v)) return [...head(4, v.length), ...v.flatMap((x) => enc(x, order))];
    const keys = order(Object.keys(v));
    return [...head(5, keys.length), ...keys.flatMap((k) => [...enc(k, order), ...enc(v[k], order)])];
  };
  const push = (d) => d.length <= 75 ? [d.length, ...d] : d.length <= 0xff ? [0x4c, d.length, ...d] : [0x4d, d.length & 0xff, d.length >> 8, ...d];
  const envelopeOf = (p, metadata) => {
    const out = [0x00, 0x63, ...push([...te.encode('ord')])];
    if (p.contentType) out.push(...push([1]), ...push([...te.encode(p.contentType)]));
    out.push(...push([7]), ...push([...te.encode('og')]));
    for (let i = 0; i < metadata.length; i += 520) out.push(...push([5]), ...push(metadata.slice(i, i + 520)));
    if (p.body) { out.push(0x00); for (let i = 0; i < p.body.length; i += 520) out.push(...push([...p.body.subarray(i, i + 520)])); }
    out.push(0x68);
    return new Uint8Array(out);
  };
  const orders = {
    reversed: (ks) => [...ks].reverse(),
    sorted: (ks) => [...ks].sort(),
    'part-first': (ks) => [...ks].sort((a, b) => (b === 'part') - (a === 'part') || (a < b ? 1 : a > b ? -1 : 0)),
  };
  const fixture = chain.inscriptions.map((x) => parseEnvelope(read(`bitcoin/${x.envelope}`)));
  const strip = (r) => ({ ...r, evidence: { ...r.evidence, inputs: r.evidence.inputs.map(({ digest, ...i }) => i) } });
  for (const [name, order] of Object.entries(orders)) {
    const envelopes = fixture.map((p) => envelopeOf(p, enc(p.metadata, order)));
    ok(envelopes.some((e, k) => !bytesEq(e, read(`bitcoin/${chain.inscriptions[k].envelope}`))), `cbor order ${name}: the re-encoded envelopes differ from the fixture's bytes`);
    const decoded = envelopes.map(parseEnvelope);
    decoded.forEach((p, k) => ok(td.decode(J(p.metadata)) === td.decode(J(fixture[k].metadata)), `cbor order ${name}: part ${k + 1} decodes to the same JSON values (T14-097)`));
    const derived = await computeReport(btcEvidence({ envelopes: Object.fromEntries(chain.inscriptions.map((x, k) => [x.id, envelopes[k]])) }));
    sameAs(strip(derived), strip(br), `cbor order ${name}: the same report apart from the inputs' digests (T14-097, T14-098)`);
  }
  // A `signers` member, as inscriptions written before D22 carry, is ignored
  // only on mainnet at height 977,150 or lower (P14.12; T14-103); this regtest
  // vector is outside that bound, so there it makes the metadata invalid like
  // any other unknown member (T14-106, T14-003).
  const withMember = (member) => fixture.map((p, k) => envelopeOf(p, enc(k === 0 ? { ...p.metadata, ...member } : p.metadata, orders.sorted)));
  const envs = (list) => Object.fromEntries(chain.inscriptions.map((x, k) => [x.id, list[k]]));
  const quiet = console.error; console.error = () => {}; // the expected FAIL lines
  const legacy = await computeReport(btcEvidence({ envelopes: envs(withMember({ signers: [{ did: last.state.author.did, log: [{ versionId: '1-zQmForged', note: 'not evidence' }] }] })) }));
  const unknown = await computeReport(btcEvidence({ envelopes: envs(withMember({ extra: 1 })) }));
  console.error = quiet;
  ok(legacy.axes.outcome === 'invalid', 'signers member on regtest: the metadata invalid (P14.12, T14-106)');
  ok(unknown.axes.outcome === 'invalid', 'unknown metadata member: invalid (P14.12, T14-003)');
  // The mainnet exception's bound, which the regtest vector cannot reach (T14-103, T14-106).
  ok(legacySignersAllowed('mainnet', 977095) && legacySignersAllowed('mainnet', 977150), 'signers member: ignored on mainnet at height 977,150 or lower (P14.12, T14-103)');
  ok(!legacySignersAllowed('mainnet', 977151) && !legacySignersAllowed('regtest', 102) && !legacySignersAllowed('signet', 100) && !legacySignersAllowed('testnet', 100), 'signers member: not ignored above height 977,150 or on any other network (P14.12, T14-106)');
}

// The author's resolved log missing (P9.33; T9-140): missing evidence, never
// acceptance. Derived only, not a vector.
{
  const absent = await computeReport(btcEvidence({ signerHistories: [] }));
  ok(absent.axes.outcome === 'incomplete' && absent.axes.identity === 'incomplete' && absent.axes.bitcoin === 'undetermined', 'no resolved author log: outcome and identity incomplete, bitcoin undetermined (P9.33, P9.16, T9-140)');
  ok(absent.diagnostics.some((d) => d.code === 'signer-history-missing' && d.rule === 'P5.6' && d.item.id === last.state.author.did), 'no resolved author log: a signer-history-missing diagnostic (P5.6, T9-140)');
  ok(!absent.entries.some((e) => e.status === 'accepted'), 'no resolved author log: no entry accepted (P5.6, T9-140)');
  shape(absent, 'missing author log report');
}

// Several logs for the author (P9.33; T9-148, T9-149): a log that fails
// anywhere is not evidence, with no verified prefix used, and the order of
// the inputs never changes the report. The failing log here is the resolved
// one with a forged second version appended. Derived only, not a vector.
{
  const good = bHistories[0];
  const forgedLine = JSON.stringify({ ...resolvedLog[0], versionId: '2-QmForgedVersionNotSignedByTheUpdateKeys', versionTime: '2026-01-02T00:00:00Z' });
  const forged = { did: good.did, source: 'https://mirror.example/did.jsonl', obtained: '2026-01-07T00:00:00Z', bytes: te.encode(td.decode(good.bytes) + forgedLine + '\n') };
  const noEvidence = ({ evidence, ...r }) => r;
  const ab = await computeReport(btcEvidence({ signerHistories: [good, forged] }));
  const ba = await computeReport(btcEvidence({ signerHistories: [forged, good] }));
  sameAs(ab, ba, 'two author logs: the same report in either input order (P9.33, P7.17, T9-148)');
  sameAs(noEvidence(ab), noEvidence(br), 'two author logs: the failing one is not evidence; the report is the one-log report apart from its inputs (P9.33, T9-148)');
  const alone = await computeReport(btcEvidence({ signerHistories: [forged] }));
  ok(alone.axes.outcome === 'incomplete' && alone.axes.identity === 'incomplete' && alone.axes.bitcoin === 'undetermined', 'failing author log alone: not evidence, its verified prefix unused; outcome and identity incomplete, bitcoin undetermined (P9.33, T9-149)');
  ok(alone.diagnostics.some((d) => d.code === 'signer-history-missing' && d.item.id === good.did) && !alone.entries.some((e) => e.status === 'accepted' || e.status === 'rejected'), 'failing author log alone: signer-history-missing, nothing accepted or rejected (P9.33, T9-149)');
  shape(alone, 'failing author log report');
}

// genesis vector (P14.1, P14.27–P14.29)
{
  const gl = parseLines(read('genesis/did.jsonl'), 'genesis log');
  ok(gl.length === 1, 'genesis: one entry');
  const ge = gl[0];
  checkOgLog(gl, authorVersions, { [resourceDigest(v1)]: read('genesis/resources/v1.md') }, 'genesis');
  eq(ge, localLog[0], 'genesis: the same entry as local entry 1');
  const scid = ge.parameters.scid;
  // P14.28 verification steps, written out independently of checkChain.
  const { proof, ...noProof } = ge;
  const placeholder = JSON.parse(JSON.stringify({ ...noProof, versionId: '{SCID}' }).split(scid).join('{SCID}'));
  ok(bytesEq(read('genesis/scid-input.json'), J(placeholder)), 'genesis: scid-input.json is the JCS form of the placeholder entry (P14.28)');
  ok(multihash(read('genesis/scid-input.json')) === scid, 'genesis: SCID is the multihash of scid-input.json (P14.28)');
  ok(bytesEq(read('genesis/entry-hash-input.json'), J({ ...noProof, versionId: scid })), 'genesis: entry-hash-input.json is the entry with versionId = SCID (P14.29)');
  ok(ge.versionId === '1-' + multihash(read('genesis/entry-hash-input.json')), 'genesis: versionId is 1- and the entry hash (P14.29)');
  ok(ge.state.id === `did:og:${scid}`, 'genesis: state.id is did:og and the SCID');
  const d = readJSON('genesis/derivation.json');
  ok(d.scid === scid && d.versionId === ge.versionId, 'genesis: derivation.json values');
  const gr = readJSON('genesis/expected-report.json');
  const gev = readJSON('genesis/evidence-set.json');
  ok(gev.inputs.every((x) => x.digest === resourceDigest(read(x.source))), 'genesis: evidence-set digests');
  // The whole report, derived from the evidence set's inputs only (P7.17, P14.25).
  const input = (kind) => read(gev.inputs.find((x) => x.kind === kind).source);
  const gres = read(gev.inputs.find((x) => x.kind === 'resource').source);
  const derived = await offChainReport({
    evidenceSet: gev,
    log: parseLines(input('log'), 'genesis evidence log'),
    authorLog: parseLines(input('signer-history'), 'genesis evidence author log'),
    resources: { [resourceDigest(gres)]: gres },
  });
  sameAs(derived, gr, 'genesis report: whole report derived from the evidence set (P14.25)'); shape(gr, 'genesis report');
  ok(gr.axes.offline === 'self-contained', 'genesis report: a complete loose evidence set is self-contained (P7.21, T7-067)');
  // Writer comparison: canonical entry bytes, JCS plus LF (P14.2, P14.3).
  ok(canonicalLog(gl) === td.decode(read('genesis/did.jsonl')), 'genesis: did.jsonl is the canonical form of its entry, JCS plus LF');
}

// relative-ids-rotated vector (P5.3, P7.20): fragment and absolute ids mixed, the entry at its named
// older author version, the key rotated later. The historical signature verifies; it is not current.
{
  const rl = parseLines(read('relative-ids-rotated/did.jsonl'), 'relative-ids-rotated log');
  const ral = parseLines(read('relative-ids-rotated/author/did.jsonl'), 'relative-ids-rotated author log');
  const versions = await webvhVersions(ral, 'relative-ids-rotated author');
  const [d1, d2] = [versions.get(ral[0].versionId), versions.get(ral[1].versionId)];
  const k1 = `${d1.id}#key-1`, k2 = `${d2.id}#key-2`;
  ok(d1.verificationMethod[0].id === '#key-1' && d1.assertionMethod[0] === k1 && d2.verificationMethod[0].id === k2 && d2.assertionMethod[0] === '#key-2', 'relative-ids-rotated: v1 and v2 each mix a fragment and an absolute id');
  ok(findMethod(d1, k1) && listsAssertion(d1, k1) && findMethod(d2, k2) && listsAssertion(d2, k2), 'relative-ids-rotated: fragment and absolute forms resolve to the same ids');
  ok(rl[0].state.author.versionId === ral[0].versionId && !findMethod(d2, k1) && !listsAssertion(d2, k1), 'relative-ids-rotated: the entry names v1; key-1 is gone at v2');
  const rv1 = read('relative-ids-rotated/resources/v1.md');
  checkOgLog(rl, versions, { [resourceDigest(rv1)]: rv1 }, 'relative-ids-rotated');
  const rev = readJSON('relative-ids-rotated/evidence-set.json');
  ok(rev.inputs.every((x) => x.digest === resourceDigest(read(x.source))), 'relative-ids-rotated: evidence-set digests');
  const derived = await offChainReport({ evidenceSet: rev, log: rl, authorLog: ral, resources: { [resourceDigest(rv1)]: rv1 } });
  const rr = readJSON('relative-ids-rotated/expected-report.json');
  sameAs(derived, rr, 'relative-ids-rotated report: whole report derived from the evidence set (P14.25)'); shape(rr, 'relative-ids-rotated report');
  ok(rr.axes.outcome === 'verified' && rr.axes.authority === 'historical' && rr.entries[0].authority === 'key-removed-since', 'relative-ids-rotated report: verified, but signed by a key removed since, not current');
}

// relative-ids vector (P5.3): the author's DID document writes its key id and
// assertionMethod reference as `#key-1`; the report must be the same verified one.
{
  const rl = parseLines(read('relative-ids/did.jsonl'), 'relative-ids log');
  const ral = parseLines(read('relative-ids/author/did.jsonl'), 'relative-ids author log');
  const rdoc = await checkWebvh(ral, 'relative-ids author');
  ok(rdoc.verificationMethod.every((v) => v.id.startsWith('#')) && rdoc.assertionMethod.every((a) => typeof a === 'string' && a.startsWith('#')), 'relative-ids: the author document uses relative ids only');
  ok(rl[0].state.author.verificationMethod === `${rdoc.id}#key-1` && rl[0].proof[0].verificationMethod === `${rdoc.id}#key-1`, 'relative-ids: signed state and proof name the absolute id (P5.1, P5.2)');
  const rv1 = read('relative-ids/resources/v1.md');
  checkOgLog(rl, rdoc, { [resourceDigest(rv1)]: rv1 }, 'relative-ids');
  const rev = readJSON('relative-ids/evidence-set.json');
  ok(rev.inputs.every((x) => x.digest === resourceDigest(read(x.source))), 'relative-ids: evidence-set digests');
  const derived = await offChainReport({ evidenceSet: rev, log: rl, authorLog: ral, resources: { [resourceDigest(rv1)]: rv1 } });
  const rr = readJSON('relative-ids/expected-report.json');
  sameAs(derived, rr, 'relative-ids report: whole report derived from the evidence set (P14.25)'); shape(rr, 'relative-ids report');
  ok(rr.axes.outcome === 'verified' && rr.entries[0].authority === 'current-key', 'relative-ids report: verified, signed by a current key');
  // Only a same-document fragment resolves (P5.3): a path, a query or a bare fragment names no method.
  const abs = `${rdoc.id}#key-1`;
  ok(findMethod(rdoc, abs) && listsAssertion(rdoc, abs), 'relative-ids: `#key-1` resolves to the absolute id');
  const withId = (id) => ({ ...rdoc, verificationMethod: [{ ...rdoc.verificationMethod[0], id }], assertionMethod: [id] });
  ok(findMethod(withId(abs), abs) && listsAssertion(withId(abs), abs), 'relative-ids: the absolute form gives the same result as the fragment');
  for (const bad of ['key-1', '/key-1', '/path#key-1', '?service=x#key-1', '#', '#key-1#key-1']) {
    ok(!findMethod(withId(bad), abs) && !listsAssertion(withId(bad), abs), `relative-ids: ${JSON.stringify(bad)} is not resolved and names no method (P5.3)`);
  }
}

// prior-format fixture: the mainnet acceptance Original of 1 November 2026 (T14-085)
{
  const PF = join(ROOT, '..', 'prior-format');
  const chain = JSON.parse(readFileSync(join(PF, 'chain.json'), 'utf8'));
  const dsha = (b) => sha(sha(b));
  const entries = [];
  for (const x of chain.inscriptions) {
    const tx = Buffer.from(readFileSync(join(PF, x.transaction), 'utf8').trim(), 'hex');
    // Parse a segwit transaction; the txid is over the serialization without marker, flag and witness.
    let i = 4;
    ok(tx[4] === 0 && tx[5] === 1, `prior ${x.revealTxid}: segwit marker`);
    i = 6;
    const varint = () => { const f = tx[i++]; if (f < 0xfd) return f; if (f === 0xfd) { const v = tx.readUInt16LE(i); i += 2; return v; } if (f === 0xfe) { const v = tx.readUInt32LE(i); i += 4; return v; } throw new Error('varint'); };
    const insStart = i;
    const nin = varint();
    for (let k = 0; k < nin; k++) { i += 36; const n = varint(); i += n + 4; }
    const nout = varint();
    for (let k = 0; k < nout; k++) { i += 8; const n = varint(); i += n; }
    const insEnd = i;
    const witness = [];
    for (let k = 0; k < nin; k++) { const n = varint(); const items = []; for (let m = 0; m < n; m++) { const l = varint(); items.push(tx.subarray(i, i + l)); i += l; } witness.push(items); }
    const lock = tx.subarray(i, i + 4); i += 4;
    ok(i === tx.length, `prior ${x.revealTxid}: whole transaction parsed`);
    const legacy = Buffer.concat([tx.subarray(0, 4), tx.subarray(insStart, insEnd), lock]);
    ok(Buffer.from(dsha(legacy)).reverse().toString('hex') === x.revealTxid, `prior ${x.revealTxid}: txid matches the transaction bytes`);
    const script = witness[0][1];
    const at = script.indexOf(Buffer.from([0x00, 0x63, 0x03, 0x6f, 0x72, 0x64]));
    ok(at >= 0, `prior ${x.revealTxid}: ord envelope in the reveal script`);
    // Read the envelope's fields: tag 1 (content type) only, then the body.
    let j = at + 6; const fields = {}; const body = [];
    const pushData = () => { const o = script[j++]; let n; if (o <= 75) n = o; else if (o === 0x4c) n = script[j++]; else if (o === 0x4d) { n = script[j] | (script[j + 1] << 8); j += 2; } else return null; const dd = script.subarray(j, j + n); j += n; return dd; };
    while (script[j] !== 0x68) {
      const tag = pushData();
      if (tag.length === 0) { while (script[j] !== 0x68) body.push(pushData()); break; }
      (fields[tag[0]] ??= []).push(pushData());
    }
    ok(Object.keys(fields).join() === '1' && td.decode(fields[1][0]) === chain.contentType, `prior ${x.revealTxid}: content type only, no metaprotocol (not an Originals inscription under P9.31)`);
    for (const e of parseLines(new Uint8Array(Buffer.concat(body)), `prior ${x.revealTxid} body`)) entries.push(e);
  }
  checkChain(entries, 'prior-format log');
  ok(entries[0].parameters.method === chain.method && chain.method !== 'og:1.0-draft.3', 'prior: method value is originals:1.0, not one this draft implements (P14.1)');
  ok(entries[0].state.id === chain.did && chain.did.startsWith('did:vh:'), 'prior: identifier is the earlier did:vh form');
  const pr = JSON.parse(readFileSync(join(PF, 'expected-report.json'), 'utf8'));
  // The whole report: a method value this draft does not implement is
  // `unsupported`, and nothing else is reported about the log (P14.1, P14.25).
  const derived = unsupportedReport({
    network: chain.network,
    inputs: chain.inscriptions.map((x) => ({ kind: 'transaction', source: `mempool.space:${x.revealTxid}`, digest: resourceDigest(new Uint8Array(Buffer.from(readFileSync(join(PF, x.transaction), 'utf8').trim(), 'hex'))) })),
  });
  ok(entries[0].parameters.method !== 'og:1.0-draft.3', 'prior: derived outcome is unsupported because the method value is not implemented');
  sameAs(derived, pr, 'prior report: whole report derived (T14-085, P14.25)'); shape(pr, 'prior report');
}

// missing-resource vector: loose inputs without version 1 (P7.21, T7-068)
{
  const mev = readJSON('missing-resource/evidence-set.json');
  ok(mev.inputs.every((x) => x.digest === resourceDigest(read(x.source))), 'missing-resource: evidence-set digests');
  const input = (kind) => read(mev.inputs.find((x) => x.kind === kind).source);
  const res = Object.fromEntries(mev.inputs.filter((x) => x.kind === 'resource').map((x) => { const b = read(x.source); return [resourceDigest(b), b]; }));
  ok(!res[resourceDigest(v1)], 'missing-resource: version 1 is not supplied');
  const derived = await offChainReport({
    evidenceSet: mev, log: parseLines(input('log'), 'missing-resource log'), authorLog: parseLines(input('signer-history'), 'missing-resource author log'), resources: res,
  });
  const mr = readJSON('missing-resource/expected-report.json');
  sameAs(derived, mr, 'missing-resource report: whole report derived from the evidence set (P14.25)'); shape(mr, 'missing-resource report');
  ok(mr.axes.offline === 'needs-external' && mr.axes.availability === 'partial', 'missing-resource: needs-external and partial (P7.21, P7.4)');
  ok(mr.diagnostics.length === 1 && mr.diagnostics[0].code === 'resource-missing' && mr.diagnostics[0].item.id === resourceDigest(v1), 'missing-resource: one resource-missing diagnostic for version 1');
}
// anchor-absent vector: the anchoring sat read in full with no anchoring publication (P9.5, T9-135)
{
  const aev = readJSON('anchor-absent/evidence-set.json');
  noPrior(aev, 'anchor-absent');
  ok(aev.inputs.every((x) => x.digest === resourceDigest(read(x.source))), 'anchor-absent: evidence-set digests');
  const input = (kind) => read(aev.inputs.find((x) => x.kind === kind).source);
  const satRead = JSON.parse(td.decode(input('sat-read')));
  ok(satRead.sat === bsr.sat && satRead.complete === true && satRead.inscriptions.length === 0, 'anchor-absent: the sat is read in full with no inscription');
  eq(satReadProblems(satRead, aev.network, aev.tip), [], 'anchor-absent: sat-read input has the P14.25 form');
  const res = Object.fromEntries(aev.inputs.filter((x) => x.kind === 'resource').map((x) => { const b = read(x.source); return [resourceDigest(b), b]; }));
  const log = parseLines(input('log'), 'anchor-absent log');
  eq(log.map((e) => e.versionId), inscribed.map((e) => e.versionId), 'anchor-absent: the copy is the anchored log');
  const derived = await anchorAbsentReport({
    evidenceSet: aev, log, authorLog: parseLines(input('signer-history'), 'anchor-absent author log'), resources: res, satRead,
  });
  const ar = readJSON('anchor-absent/expected-report.json');
  sameAs(derived, ar, 'anchor-absent report: whole report derived from the evidence set (P14.25)'); shape(ar, 'anchor-absent report');
  ok(!('bitcoin' in ar) && ar.axes.bitcoin === 'not-anchored' && ar.entries[ar.entries.length - 1].status === 'ignored', 'anchor-absent: not anchored, the anchoring entry ignored, no bitcoin member');
}
// deactivated vector: a valid deactivation, and the lifecycle axis (P6.5, P7.18, T7-080)
{
  const dev = readJSON('deactivated/evidence-set.json');
  ok(dev.inputs.every((x) => x.digest === resourceDigest(read(x.source))), 'deactivated: evidence-set digests');
  const input = (kind) => read(dev.inputs.find((x) => x.kind === kind).source);
  const res = Object.fromEntries(dev.inputs.filter((x) => x.kind === 'resource').map((x) => { const b = read(x.source); return [resourceDigest(b), b]; }));
  const log = parseLines(input('log'), 'deactivated log');
  eq(log.slice(0, 2), localLog, 'deactivated: the local log, then a deactivation of its version 2');
  ok(log[2].state.operation === 'deactivate' && log[2].parameters.deactivated === true && log[2].state.asset.status === 'deactivated', 'deactivated: parameter, operation and status agree (P6.5)');
  const derived = await offChainReport({ evidenceSet: dev, log, authorLog: parseLines(input('signer-history'), 'deactivated author log'), resources: res });
  const dr = readJSON('deactivated/expected-report.json');
  sameAs(derived, dr, 'deactivated report: whole report derived from the evidence set (P14.25)'); shape(dr, 'deactivated report');
  ok(dr.axes.lifecycle === 'deactivated' && dr.checkpoint === log[2].versionId, 'deactivated: lifecycle deactivated at the deactivation (P7.18, T7-080)');
  ok(defaultCheck(dr), 'deactivated: the default check passes; lifecycle is presented, not failed (P7.22, T7-080)');
  // The shared projection is tied to the verifier-selected checkpoint, not the stored log tail.
  ok(lifecycleAt(log, log[1].versionId) === 'active' && lifecycleAt(log, log[2].versionId) === 'deactivated',
    'lifecycle: a later known entry does not change an earlier selected checkpoint (P7.18, T7-080)');
  // Report-policy test only: the regtest harness does not model a second publication.
  const anchoredDeactivation = { ...br, checkpoint: log[2].versionId,
    axes: { ...br.axes, lifecycle: lifecycleAt(log, log[2].versionId) } };
  ok(anchoredDeactivation.axes.lifecycle === 'deactivated' && defaultCheck(anchoredDeactivation) && transferCheck(anchoredDeactivation),
    'deactivation report policy: at sufficient anchor depth the checks still pass (P7.22, T7-080)');
}
for (const v of ['genesis', 'local', 'missing-resource', 'bitcoin', 'anchor-absent']) ok(readJSON(`${v}/expected-report.json`).axes.lifecycle === 'active', `${v}: lifecycle active (P7.18)`);
for (const v of ['genesis', 'local', 'missing-resource', 'deactivated']) noPrior(readJSON(`${v}/evidence-set.json`), v);
// T14-101: each diagnostic code carries the one rule P14.25 fixes for it.
{
  const RULE = {
    'target-missing': ['P3.2'], 'resource-missing': ['P7.4'], 'resource-mismatch': ['P7.4'], 'signer-history-missing': ['P5.6'],
    'signer-version-missing': ['P7.8'], 'proof-unchecked': ['P7.19'], 'anchoring-sat-not-read': ['P7.14', 'P9.17', 'P9.10'],
    'signer-sat-not-read': ['P9.35'], 'inscription-unverifiable': ['P9.15'], 'publication-waiting': ['P9.36'],
    'input-unusable': ['P7.17'], 'insufficient-depth': ['P7.22'], 'signer-sat-with-holder': ['P5.13'], 'reserved-sat-taken': ['P9.38'],
  };
  eq(Object.keys(RULE).sort(), CODES.filter((c) => c !== 'entry-rejected').sort(), 'diagnostics: every code but entry-rejected has a fixed rule (P14.25)');
  for (const v of ['genesis', 'local', 'missing-resource', 'bitcoin', 'anchor-absent']) {
    for (const d of readJSON(`${v}/expected-report.json`).diagnostics) if (d.code !== 'entry-rejected') ok(RULE[d.code].includes(d.rule), `${v}: ${d.code} carries rule ${d.rule}, the one P14.25 fixes (T14-101)`);
  }
}
{ const { checks, failures } = stats(); console.log(`${checks} checks, ${failures} failures`); process.exit(failures ? 1 : 0); }
