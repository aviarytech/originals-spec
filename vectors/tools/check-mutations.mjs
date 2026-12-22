// Mutation cases for the independent checker (T14-091): logs that break a rule the
// checker claims to cover must fail it, and valid logs it used to refuse must pass.
// Signing uses the generator's helpers; what is under test is verify-lib.mjs.
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { base58, base64urlnopad } from '@scure/base';
import canonicalize from 'canonicalize';
import { utf8, digest, key, pqKey, proof, pqProof, hybrid, genesis, next } from './lib.mjs';
import { checkOgLog, checkWebvh, webvhVersions, counts } from './verify-lib.mjs';

let checks = 0, failures = 0;
// Runs one checker call and reports whether it failed, without counting its failures as this run's.
function fails(f) {
  const before = { ...counts }, error = console.error;
  console.error = () => {};
  try { f(); } catch { counts.failures++; } finally { console.error = error; }
  const failed = counts.failures > before.failures;
  Object.assign(counts, before);
  return failed;
}
const expect = (label, wantFail, f) => { checks++; const got = fails(f); if (got !== wantFail) { failures++; console.error(`FAIL ${label}: checker ${got ? 'refused' : 'accepted'} it`); } };

const updateKey = key('mutation author update key');
const key1 = key('mutation author key-1'), key2 = key('mutation author key-2');
const pq1 = pqKey('mutation author pq-1'), pq2 = pqKey('mutation author pq-2');
const webvhSigner = (k) => (doc) => proof(k, doc, `did:key:${k.multikey}#${k.multikey}`, { created: doc.versionTime });
const T = 'did:webvh:{SCID}:author.example';
const a1 = genesis({ versionId: '{SCID}', versionTime: '2026-01-01T00:00:00Z',
  parameters: { method: 'did:webvh:1.0', scid: '{SCID}', updateKeys: [updateKey.multikey] },
  state: { '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'], id: T,
    verificationMethod: [{ id: `${T}#key-1`, type: 'Multikey', controller: T, publicKeyMultibase: key1.multikey },
      { id: `${T}#pq-1`, type: 'Multikey', controller: T, publicKeyMultibase: pq1.multikey }], assertionMethod: [`${T}#key-1`, `${T}#pq-1`] } }, webvhSigner(updateKey)).entry;
const AUTHOR = a1.state.id;
// Version 2 of the author DID replaces key-1 with key-2.
const a2 = next(a1, { versionTime: '2026-01-02T12:00:00Z', parameters: {}, state: { ...a1.state,
  verificationMethod: [{ id: `${AUTHOR}#key-2`, type: 'Multikey', controller: AUTHOR, publicKeyMultibase: key2.multikey },
    { id: `${AUTHOR}#pq-2`, type: 'Multikey', controller: AUTHOR, publicKeyMultibase: pq2.multikey }], assertionMethod: [`${AUTHOR}#key-2`, `${AUTHOR}#pq-2`] } }, webvhSigner(updateKey));
const v1only = await webvhVersions([a1], 'mutation author');
const rotated = await webvhVersions([a1, a2], 'mutation author');
await checkWebvh([a1, a2], 'mutation author v2');

const body = utf8('# fixture\n');
const desc = (mediaType = 'text/markdown', size = body.length) => ({ mediaType, size, digest: digest(body) });
const ref1 = (versionId = a1.versionId) => ({ did: AUTHOR, verificationMethod: `${AUTHOR}#key-1`, versionId });
const ref2 = { did: AUTHOR, verificationMethod: `${AUTHOR}#key-2`, versionId: a2.versionId };
// Each Ed25519 key's ML-DSA-44 partner, and the fragment of its verification method.
const PQ = new Map([[key1, [pq1, '#pq-1']], [key2, [pq2, '#pq-2']]]);
const sign = (k, ref) => hybrid(k, PQ.get(k)[0], ref, ref.did + PQ.get(k)[1]);
const create = (ref, signer = sign(key1, ref)) => genesis({ versionId: '{SCID}', versionTime: '2026-01-02T00:00:00Z', parameters: { method: 'og:1.0-draft.3', scid: '{SCID}', updateKeys: [] },
  state: { id: 'did:og:{SCID}', operation: 'create', author: ref, asset: { name: 'x', status: 'active', network: 'regtest', resource: desc(), aliases: [] }, transitions: [{ from: null, to: digest(body) }] } }, signer).entry;
const g = create(ref1());
const update = (state, k = key1, ref = ref1()) => next(g, { versionTime: '2026-01-03T00:00:00Z', parameters: {}, state: { ...g.state, operation: 'update', ...state } }, sign(k, ref));
const res = { [digest(body)]: body };

expect('baseline genesis passes', false, () => checkOgLog([g], v1only, res, 'm'));
expect('entry naming an author versionId the author log does not contain (P5.3)', true,
  () => checkOgLog([create(ref1('9-QmNotInTheAuthorLogNotInTheAuthorLogNotIn'))], v1only, res, 'm'));
expect('genesis signed with key-1 at v1, after the author moved to key-2 in v2 (T7-005)', false, () => checkOgLog([g], rotated, res, 'm'));
expect('later entry signed with key-2 naming v2 (T5-039)', false,
  () => checkOgLog([g, update({ author: ref2, asset: { ...g.state.asset, name: 'y' }, transitions: [] }, key2, ref2)], rotated, res, 'm'));
expect('later entry naming an older author version than the previous one (T5-012)', true, () => {
  const e2 = update({ author: ref2, asset: { ...g.state.asset, name: 'y' }, transitions: [] }, key2, ref2);
  const e3 = next(e2, { versionTime: '2026-01-04T00:00:00Z', parameters: {}, state: { ...e2.state, author: ref1(), asset: { ...e2.state.asset, name: 'z' } } }, sign(key1, ref1()));
  checkOgLog([g, e2, e3], rotated, res, 'm');
});
expect('mediaType change with the transition {d, d} (T4-009, P14.6)', false,
  () => checkOgLog([g, update({ asset: { ...g.state.asset, resource: desc('text/plain') }, transitions: [{ from: digest(body), to: digest(body) }] })], v1only, res, 'm'));
expect('mediaType change with no transition (P14.6)', true,
  () => checkOgLog([g, update({ asset: { ...g.state.asset, resource: desc('text/plain') }, transitions: [] })], v1only, res, 'm'));
expect('size change with the digest unchanged, no bytes supplied (P14.6)', true,
  () => checkOgLog([g, update({ asset: { ...g.state.asset, resource: desc('text/markdown', 999) }, transitions: [] })], v1only, {}, 'm'));

// Fragment ids (P5.3) with a later rotation: the entry checks at the version it names, never only the newest.
{
  const FT = 'did:webvh:{SCID}:fragments.example';
  const f1 = genesis({ versionId: '{SCID}', versionTime: '2026-01-01T00:00:00Z',
    parameters: { method: 'did:webvh:1.0', scid: '{SCID}', updateKeys: [updateKey.multikey] },
    state: { '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'], id: FT,
      verificationMethod: [{ id: '#key-1', type: 'Multikey', controller: FT, publicKeyMultibase: key1.multikey },
        { id: '#pq-1', type: 'Multikey', controller: FT, publicKeyMultibase: pq1.multikey }], assertionMethod: ['#key-1', '#pq-1'] } }, webvhSigner(updateKey)).entry;
  const FD = f1.state.id;
  const f2 = next(f1, { versionTime: '2026-01-02T12:00:00Z', parameters: {}, state: { ...f1.state,
    verificationMethod: [{ id: '#key-2', type: 'Multikey', controller: FD, publicKeyMultibase: key2.multikey },
      { id: '#pq-2', type: 'Multikey', controller: FD, publicKeyMultibase: pq2.multikey }], assertionMethod: ['#key-2', '#pq-2'] } }, webvhSigner(updateKey));
  const fVersions = await webvhVersions([f1, f2], 'mutation fragment author');
  const fref = { did: FD, verificationMethod: `${FD}#key-1`, versionId: f1.versionId };
  const fg = genesis({ versionId: '{SCID}', versionTime: '2026-01-02T00:00:00Z', parameters: { method: 'og:1.0-draft.3', scid: '{SCID}', updateKeys: [] },
    state: { id: 'did:og:{SCID}', operation: 'create', author: fref, asset: { name: 'x', status: 'active', network: 'regtest', resource: desc(), aliases: [] }, transitions: [{ from: null, to: digest(body) }] } }, sign(key1, fref)).entry;
  expect('fragment ids: entry by #key-1 at the v1 it names, after rotation to #key-2 (P5.3, T7-005)', false, () => checkOgLog([fg], fVersions, res, 'm'));
  expect('fragment ids: the same entry checked only against the newest version (P5.3)', true, () => checkOgLog([fg], fVersions.get(f2.versionId), res, 'm'));
  expect('fragment ids: a path-relative id is not resolved (P5.3)', true, () => checkOgLog([fg], new Map([[f1.versionId, { ...fVersions.get(f1.versionId), verificationMethod: [{ ...fVersions.get(f1.versionId).verificationMethod[0], id: '/x#key-1' }] }]]), res, 'm'));
}

// Hybrid signatures (P5.2, P5.12, P14.8, D26): both proofs are required, in order, each valid.
{
  const ref = ref1();
  const J = (v) => utf8(canonicalize(v));
  const dataFor = (options, doc) => { const d = new Uint8Array(64); d.set(sha256(J(options)), 0); d.set(sha256(J(doc)), 32); return d; };
  // A genesis whose proof array is whatever `proofs` returns for the unsigned entry.
  const withProofs = (proofs, r = ref) => create(r, proofs);
  const ed = (doc) => proof(key1, doc, ref.verificationMethod);
  const PQVM = `${AUTHOR}#pq-1`;
  const ml = (doc) => pqProof(pq1, doc, PQVM);
  // An ML-DSA proof over the right bytes, signed with options the caller picks.
  const mlWith = (opts, encode = (sig) => 'u' + base64urlnopad.encode(sig)) => (doc) => {
    const options = { type: 'DataIntegrityProof', cryptosuite: 'mldsa44-jcs-2024', verificationMethod: PQVM, proofPurpose: 'assertionMethod' };
    return { ...options, proofValue: encode(ml_dsa44.sign(dataFor(options, doc), pq1.secret, opts)) };
  };
  expect('hybrid: both proofs, Ed25519 then ML-DSA-44 (P5.2)', false, () => checkOgLog([withProofs((d) => [ed(d), ml(d)])], v1only, res, 'm'));
  expect('hybrid: Ed25519 proof only, as under og:1.0-draft.1 (T5-066)', true, () => checkOgLog([withProofs((d) => [ed(d)])], v1only, res, 'm'));
  expect('hybrid: ML-DSA-44 proof only (T5-066)', true, () => checkOgLog([withProofs((d) => [ml(d)])], v1only, res, 'm'));
  expect('hybrid: the two proofs in the other order, a Data Integrity proof set having no order (T5-067)', false, () => checkOgLog([withProofs((d) => [ml(d), ed(d)])], v1only, res, 'm'));
  expect('hybrid: a third proof (T5-017)', true, () => checkOgLog([withProofs((d) => [ed(d), ml(d), ml(d)])], v1only, res, 'm'));
  expect('hybrid: ML-DSA-44 signature by another key (T5-065)', true,
    () => checkOgLog([withProofs((d) => [ed(d), pqProof(pq2, d, PQVM)])], v1only, res, 'm'));
  expect('hybrid: Ed25519 signature by another key beside a valid ML-DSA-44 proof (T5-065)', true,
    () => checkOgLog([withProofs((d) => [proof(key2, d, ref.verificationMethod), ml(d)])], v1only, res, 'm'));
  expect('hybrid: hedged ML-DSA.Sign is accepted like the deterministic variant (T14-113)', false,
    () => checkOgLog([withProofs((d) => [ed(d), mlWith({})(d)])], v1only, res, 'm'));
  expect('hybrid: ML-DSA-44 signed with a non-empty context string (T14-112)', true,
    () => checkOgLog([withProofs((d) => [ed(d), mlWith({ context: utf8('originals') })(d)])], v1only, res, 'm'));
  expect('hybrid: ML-DSA-44 proofValue in base58btc (T14-110)', true,
    () => checkOgLog([withProofs((d) => [ed(d), mlWith({ extraEntropy: false }, (sig) => 'z' + base58.encode(sig))(d)])], v1only, res, 'm'));
  expect('hybrid: ML-DSA-44 proofValue with base64 padding (T14-110)', true,
    () => checkOgLog([withProofs((d) => [ed(d), mlWith({ extraEntropy: false }, (sig) => 'u' + Buffer.from(sig).toString('base64url') + '==')(d)])], v1only, res, 'm'));
  expect('hybrid: ML-DSA-44 proof with an extra member (T14-114)', true,
    () => checkOgLog([withProofs((d) => [ed(d), { ...ml(d), previousProof: 'urn:x' }])], v1only, res, 'm'));
  expect('hybrid: two eddsa-jcs-2022 proofs and no mldsa44-jcs-2024 proof (T5-066)', true, () => checkOgLog([withProofs((d) => [ed(d), ed(d)])], v1only, res, 'm'));
  expect('hybrid: signer reference with an extra member, such as pqVerificationMethod (P14.4)', true,
    () => checkOgLog([create({ ...ref, pqVerificationMethod: PQVM })], v1only, res, 'm'));
  expect('hybrid: ML-DSA-44 proof naming the Ed25519 proof\'s verification method (T5-068)', true,
    () => checkOgLog([withProofs((d) => [ed(d), pqProof(pq1, d, ref.verificationMethod)])], v1only, res, 'm'));
  expect('hybrid: ML-DSA-44 proof naming a verification method of another DID (T5-068)', true,
    () => checkOgLog([withProofs((d) => [ed(d), pqProof(pq1, d, 'did:webvh:QmOther:other.example#pq-1')])], v1only, res, 'm'));
  const doc1 = v1only.get(a1.versionId);
  expect('hybrid: ML-DSA-44 method not under assertionMethod (T5-069)', true,
    () => checkOgLog([g], new Map([[a1.versionId, { ...doc1, assertionMethod: [`${AUTHOR}#key-1`] }]]), res, 'm'));
  expect('hybrid: ML-DSA-44 key written in base58btc (T14-111)', true, () => checkOgLog([g], new Map([[a1.versionId, {
    ...doc1, verificationMethod: doc1.verificationMethod.map((v) => (v.id.endsWith('#pq-1') ? { ...v, publicKeyMultibase: 'z' + base58.encode(base64urlnopad.decode(v.publicKeyMultibase.slice(1))) } : v)),
  }]]), res, 'm'));
  expect('hybrid: an Ed25519 key in the method the ML-DSA-44 proof names (T14-111)', true, () => checkOgLog([g], new Map([[a1.versionId, {
    ...doc1, verificationMethod: doc1.verificationMethod.map((v) => (v.id.endsWith('#pq-1') ? { ...v, publicKeyMultibase: key1.multikey } : v)),
  }]]), res, 'm'));
}

// Reserved sats (P9.37, P9.38, P14.5; D28). The anchoring entry carries a did:btco alias and a body.
{
  const createSat = (sat) => genesis({ versionId: '{SCID}', versionTime: '2026-01-02T00:00:00Z', parameters: { method: 'og:1.0-draft.3', scid: '{SCID}', updateKeys: [] },
    state: { id: 'did:og:{SCID}', operation: 'create', author: ref1(), asset: { name: 'x', status: 'active', network: 'regtest', resource: desc(), aliases: [], sat }, transitions: [{ from: null, to: digest(body) }] } }, sign(key1, ref1())).entry;
  const gs = createSat('1927917275413739');
  const after = (gen, asset) => next(gen, { versionTime: '2026-01-03T00:00:00Z', parameters: {}, state: { ...gen.state, operation: 'update', asset: { ...gen.state.asset, ...asset }, transitions: [] } }, sign(key1, ref1()));
  expect('sat: genesis reserving a sat (T9-156)', false, () => checkOgLog([gs], v1only, res, 'm'));
  expect('sat: anchored on the reserved sat (T9-156)', false, () => checkOgLog([gs, after(gs, { aliases: ['did:btco:reg:1927917275413739'], body: 'full' })], v1only, res, 'm'));
  expect('sat: anchored on another sat (T9-157)', true, () => checkOgLog([gs, after(gs, { aliases: ['did:btco:reg:1927917275413740'], body: 'full' })], v1only, res, 'm'));
  expect('sat: later entry changes the reserved sat (T9-158)', true, () => checkOgLog([gs, after(gs, { sat: '1927917275413740' })], v1only, res, 'm'));
  const { sat: _dropped, ...unreserved } = gs.state.asset;
  expect('sat: later entry drops the reserved sat (T9-158)', true, () => checkOgLog([gs, next(gs, { versionTime: '2026-01-03T00:00:00Z', parameters: {}, state: { ...gs.state, operation: 'update', asset: unreserved, transitions: [] } }, sign(key1, ref1()))], v1only, res, 'm'));
  expect('sat: later entry adds a sat the genesis entry did not reserve (T9-158)', true, () => checkOgLog([g, update({ asset: { ...g.state.asset, sat: '5' }, transitions: [] })], v1only, res, 'm'));
  expect('sat: leading zero (T14-115)', true, () => checkOgLog([createSat('01')], v1only, res, 'm'));
  expect('sat: a sign (T14-115)', true, () => checkOgLog([createSat('+5')], v1only, res, 'm'));
  expect('sat: at the total supply of sats (T14-115)', true, () => checkOgLog([createSat('2099999997690000')], v1only, res, 'm'));
  expect('sat: a number, not a string (P14.5)', true, () => checkOgLog([createSat(5)], v1only, res, 'm'));
}

console.log(`${checks} mutation checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
