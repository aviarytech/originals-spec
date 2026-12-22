// Section 5: signers, author continuity and editors, off Bitcoin. The rows that
// depend on chain order are in 05-btco.mjs.
import { row, lineOf, start, refuses, accepts, refusesGenesis, evidence, webvh, vh, Signer, World, clone, proof, freshKey, key, jcs, logBytes, utf8, grant, concat, digest, input, btcoDid, MULTIKEY_CONTEXT, BtcoSigner, Chain, next, genesis } from './_kit.mjs';
import { base58 } from '@scure/base';
import { sha256 } from '@noble/hashes/sha2.js';
import { secp256k1, schnorr } from '@noble/curves/secp256k1.js';

const setGrants = (w, ...grants) => w.entry((s) => { s.asset.editors = grants; });
const withEditor = (allowed) => (w) => { const editor = webvh(); setGrants(w, grant(editor, allowed)); return editor; };

row('T5-001', 'a broken chain or reordered entries', async (t) => {
  const { world: w } = start(); w.rename('third'); w.rename('fourth');
  const [a, b, c, d] = w.entries;
  for (const [what, log] of [['reordered', [a, c, b, d]], ['an entry left out', [a, b, d]]]) {
    const r = await t.report(evidence(w, { logs: [log] }));
    t.axes(r, { history: 'invalid', outcome: 'invalid' }, what);
    t.ok(r.checkpoint !== d.versionId, `${what}: state derived past the failure`);
  }
  t.verified(await t.report(evidence(w)));
});
row('T5-002', 'a valid key of an identity with no grant', async (t) => {
  await refuses(t, 'a stranger as editor', (w) => { const s = webvh(); return { entry: w.rename('mine', { by: s, editor: true }), signers: [s] }; }, { rules: ['P5.4', 'P5.16', 'P5.17'] });
  await refuses(t, 'an editor outside its grant', (w) => { const e = withEditor({ metadata: true })(w); return { entry: w.rename('mine', { by: e, editor: true }), signers: [e] }; }, { rules: ['P5.4', 'P5.16', 'P5.17'] });
});
row('T5-003', 'a key that is not a method of the named signer', async (t) => {
  await refuses(t, 'author entry', (w) => w.rename('x', { signWith: freshKey('other') }), { rules: ['P5.3', 'P5.4'], identity: true });
  await refuses(t, 'editor entry', (w) => { const e = withEditor({ name: true })(w); return { entry: w.rename('x', { by: e, editor: true, signWith: freshKey('other') }), signers: [e] }; }, { rules: ['P5.3', 'P5.4'], identity: true });
});
/** The author's newest version has this document; an entry signed with its key names it. */
const withDocument = (edit) => (w, a) => { const doc = a.document(a.location, a.keys); a.append(edit(doc, a) ?? doc); return w.rename('x', { ref: a.ref('key-1') }); };
row('T5-004', 'a method with the wrong binding or relationship', async (t) => {
  await accepts(t, 'the unchanged document', withDocument(() => {}));
  await refuses(t, 'under keyAgreement only', withDocument((d) => { d.keyAgreement = d.assertionMethod; delete d.assertionMethod; }), { rules: 'P5.3', identity: true });
  await refuses(t, 'a method the document does not hold', (w, a) => w.rename('x', { ref: a.ref('key-9') }), { rules: 'P5.3', identity: true });
});
row('T5-005', 'non-empty updateKeys, or nextKeyHashes', async (t) => {
  await refuses(t, 'updateKeys', (w, a) => w.rename('x', { parameters: { updateKeys: [a.key.multikey] } }), { rules: ['P5.10', 'P5.9', 'P14.1'] });
  await refuses(t, 'nextKeyHashes', (w) => w.rename('x', { parameters: { nextKeyHashes: [w.scid] } }), { rules: ['P5.10', 'P5.9', 'P14.1'] });
});
row('T5-006', 'a key the author DID added', async (t) => {
  await accepts(t, 'the added key', (w, a) => { const k = freshKey('added'); a.rotate({ ...a.keys, 'key-2': k }); return w.rename('x', { ref: a.ref('key-2'), signWith: k }); });
});
row('T5-007', 'a key outside assertionMethod', (t) => refuses(t, 'no assertionMethod', withDocument((d) => { d.assertionMethod = []; }), { rules: 'P5.3', identity: true }));
row('T5-008', 'a key that is also an updateKey of the author’s log', async (t) => {
  await refuses(t, 'the update key', (w, a) => { a.rotate({ ...a.keys, 'key-2': a.update }); return w.rename('x', { ref: a.ref('key-2'), signWith: a.update }); }, { rules: 'P5.3', identity: true });
});
row('T5-009', 'a signer reference with no versionId', async (t) => {
  await refuses(t, 'no versionId', (w, a) => { const { versionId, ...ref } = a.ref(); return w.rename('x', { ref }); }, { rules: ['P5.1', 'P14.4'] });
});
row('T5-010', 'a method from another DID, another controller, or authentication only', async (t) => {
  await refuses(t, 'another DID’s method', (w, a) => { const b = webvh(); return { entry: w.rename('x', { ref: { ...a.ref(), verificationMethod: b.ref().verificationMethod }, signWith: b.key }), signers: [b] }; }, { rules: 'P5.3', identity: true });
  await refuses(t, 'another controller', withDocument((d) => { d.verificationMethod[0].controller = 'did:web:other.example'; }), { rules: 'P5.3', identity: true });
  await refuses(t, 'authentication only', withDocument((d) => { d.authentication = d.assertionMethod; delete d.assertionMethod; }), { rules: 'P5.3', identity: true });
});
row('T5-011', 'a key as a JWK or another encoding', async (t) => {
  await refuses(t, 'a JWK', withDocument((d, a) => { const m = d.verificationMethod[0]; m.type = 'JsonWebKey'; delete m.publicKeyMultibase; m.publicKeyJwk = { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(a.key.pub).toString('base64url') }; }), { rules: ['P5.3', 'P14.8'], identity: true });
  await refuses(t, 'Ed25519VerificationKey2020', withDocument((d) => { d.verificationMethod[0].type = 'Ed25519VerificationKey2020'; }), { rules: ['P5.3', 'P14.8'], identity: true });
  await refuses(t, 'a base64url multibase', withDocument((d, a) => { d.verificationMethod[0].publicKeyMultibase = 'u' + Buffer.from(concat(Uint8Array.of(0xed, 1), a.key.pub)).toString('base64url'); }), { rules: ['P5.3', 'P14.8'], identity: true });
});
row('T5-012', 'another author, or an older version of the author DID', async (t) => {
  await refuses(t, 'another author', (w) => { const b = webvh(); return { entry: w.rename('x', { by: b }), signers: [b] }; }, { rules: 'P5.8' });
  await refuses(t, 'an older version', (w, a) => { const old = a.ref(); a.rotate({ ...a.keys, 'key-2': freshKey() }); w.rename('newer'); return w.rename('older', { ref: old }); }, { rules: 'P5.8' });
});
row('T5-013', 'an author DID method the profile does not list', async (t) => {
  const k = freshKey(); const did = `did:key:${k.multikey}`;
  const ref = { did, verificationMethod: `${did}#${k.multikey}`, versionId: '1' };
  await refusesGenesis(t, 'a did:key author', { state: { author: ref }, sign: (d) => proof(k, d, ref.verificationMethod) });
});
row('T5-017', 'two proofs', async (t) => {
  await refuses(t, 'two proofs', (w) => { const e = w.rename('x'); e.proof = [e.proof[0], e.proof[0]]; return e; }, { rules: ['P5.2', 'P14.8', 'P14.27'] });
});
row('T5-018', 'another cryptosuite', async (t) => {
  for (const suite of ['bip340-jcs-2025', 'ecdsa-jcs-2019', 'eddsa-rdfc-2022']) await refuses(t, suite, (w, a) => w.rename('x', { sign: (d) => proof(a.key, d, a.ref().verificationMethod, { cryptosuite: suite }) }), { rules: ['P5.12', 'P14.8'] });
});
row('T5-019', 'a delta in place of the full state', async (t) => {
  await refuses(t, 'only what changed', (w) => w.entry((s) => { s.asset = { name: 'x' }; }), { rules: ['P5.1', 'P14.4', 'P14.5'] });
});
row('T5-020', 'duplicate JSON keys, or an unlisted state member', async (t) => {
  await refuses(t, 'a duplicate key', (w) => { const entry = w.rename('real'); return { entry, log: lineOf(w, (l) => l.replace('"name":"real"', '"name":"real","name":"real"')) }; }, { rules: ['P5.7', 'P14.3', 'P14.4'] });
  await refuses(t, 'an unlisted member', (w) => { const e = w.rename('x'); e.state.note = 'unsigned'; return e; }, { rules: ['P5.7', 'P14.3', 'P14.4'] });
});
row('T5-027', 'an editor changes `body` with no resource grant', async (t) => {
  // Before anchoring `body` is not allowed at all; the anchored form is in 09-anchored.mjs.
  await refuses(t, 'body set by an editor', (w) => { const e = withEditor({ name: true })(w); return { entry: w.entry((s) => { s.asset.body = 'full'; }, { by: e, editor: true }), signers: [e] }; }, { rules: ['P5.16', 'P9.30', 'P14.5'] });
});
row('T5-030', 'a did:vh signer log of another method version', async (t) => {
  const { world } = start({ author: vh({ methodValue: 'did:vh:0.9' }) });
  const r = await t.report(evidence(world));
  t.axes(r, { identity: 'incomplete', outcome: 'incomplete' });
  t.diagnostic(r, 'signer-history-missing', { kind: 'signer', id: world.author.did }, 'P5.6');
  t.verified(await t.report(evidence(start({ author: vh() }).world)), 'did:vh:1.0');
});
row('T5-032', 'two editors, each within its grant', async (t) => {
  const { author, world: w } = start(); const [a, b] = [webvh(), vh()];
  setGrants(w, grant(a, { name: true }), grant(b, { resource: true }));
  const one = w.rename('by a', { by: a, editor: true }); const two = w.edit('by b', { by: b, editor: true });
  const r = await t.report(evidence(w, { histories: [author, a, b] }));
  t.verified(r); t.status(r, one, 'accepted'); t.status(r, two, 'accepted');
  for (const s of [a, b]) t.ok(r.signers.some((x) => x.did === s.did && x.role === 'editor'), `${s.method} editor is not listed as an editor`);
});
row('T5-033', 'an editor changes content outside its grant', async (t) => {
  const kinds = { name: (s) => { s.asset.name = 'x'; }, metadata: (s) => { s.asset.metadata = { a: 1 }; }, resource: (s, w) => w.version(s, 'x') };
  for (const [kind, change] of Object.entries(kinds)) {
    const others = Object.fromEntries(Object.keys(kinds).filter((k) => k !== kind).map((k) => [k, true]));
    const make = (allowed) => (w) => { const e = withEditor(allowed)(w); return { entry: w.entry((s) => change(s, w), { by: e, editor: true }), signers: [e] }; };
    await refuses(t, `${kind} without its grant`, make(others), { rules: 'P5.16' });
    await accepts(t, `${kind} with its grant`, make({ [kind]: true }));
  }
});
row('T5-034', 'an editor changes grants, aliases, lifecycle or parameters, anchors or deactivates', async (t) => {
  const all = { name: true, metadata: true, resource: true };
  const by = (change, options = {}) => (w) => { const e = withEditor(all)(w); return { entry: w.entry((s) => change(s, e), { by: e, editor: true, ...options }), signers: [e] }; };
  await refuses(t, 'grants', by((s) => { s.asset.editors.push(grant(webvh(), all)); }), { rules: 'P5.16' });
  await refuses(t, 'aliases', by((s) => { s.asset.aliases.push(webvh().did); }), { rules: 'P5.16' });
  await refuses(t, 'parameters', by((s) => { s.asset.name = 'x'; }, { parameters: { updateKeys: [] } }), { rules: ['P5.16', 'P14.1'] });
  await refuses(t, 'an anchoring entry', by((s) => { s.asset.aliases.push(btcoDid(7_000_000_001)); s.asset.body = 'none'; }), { rules: ['P5.16', 'P9.10'] });
  await refuses(t, 'a deactivation', by((s) => { s.operation = 'deactivate'; s.asset.status = 'deactivated'; }, { parameters: { deactivated: true } }), { rules: ['P5.16', 'P6.5'] });
});
row('T5-035', 'an editor entry with another author reference', async (t) => {
  await refuses(t, 'a newer author version', (w, a) => { const e = withEditor({ name: true })(w); a.rotate({ ...a.keys, 'key-2': freshKey() }); return { entry: w.rename('x', { by: e, editor: true, authorRef: a.ref() }), signers: [e] }; }, { rules: 'P5.16' });
});
row('T5-036', 'an editor with no grant in the parent, or a revoked one', async (t) => {
  await refuses(t, 'after revocation', (w) => { const e = withEditor({ name: true })(w); w.rename('ok', { by: e, editor: true }); w.entry((s) => { delete s.asset.editors; }); return { entry: w.rename('x', { by: e, editor: true }), signers: [e] }; }, { rules: 'P5.17' });
  await refuses(t, 'a grant the entry gives itself', (w) => { const e = webvh(); return { entry: w.entry((s) => { s.asset.name = 'x'; s.asset.editors = [grant(e, { name: true })]; }, { by: e, editor: true }), signers: [e] }; }, { rules: ['P5.17', 'P5.16'] });
});
row('T5-037', 'an editor’s earlier entries after revocation', async (t) => {
  const { author, world: w } = start(); const e = withEditor({ name: true })(w);
  const early = w.rename('by the editor', { by: e, editor: true }); w.entry((s) => { delete s.asset.editors; });
  const r = await t.report(evidence(w, { histories: [author, e] }));
  t.verified(r); t.status(r, early, 'accepted');
});
const grantRefused = (t, what, make, rules = 'P5.15') => refuses(t, what, (w, a) => { const made = make(w, a); const grants = made.grants ?? made; return { entry: setGrants(w, ...grants), signers: made.signers ?? [] }; }, { rules });
row('T5-038', 'grants P5.15 does not allow', async (t) => {
  await grantRefused(t, 'the author DID', (w, a) => [grant(a, { name: true })]);
  await grantRefused(t, 'the author’s SCID elsewhere', (w, a) => [{ did: `did:webvh:${a.scid}:other.example`, name: true, metadata: false, resource: false }]);
  await grantRefused(t, 'the same editor twice', () => { const e = webvh(); return [grant(e, { name: true }), grant(e, { metadata: true })]; });
  await grantRefused(t, 'an unlisted method', () => [{ did: 'did:web:editor.example', name: true, metadata: false, resource: false }]);
});
row('T5-039', 'an author moved under portability, then rotated', async (t) => {
  await accepts(t, 'a new key at the new location', (w, a) => { a.move('moved.example.com'); a.replaceKey(); return w.rename('after the move'); });
});
row('T5-042', 'after a move, a method whose controller is the old DID', async (t) => {
  await refuses(t, 'the old controller', (w, a) => {
    const old = a.location; a.move('moved.example.com');
    const doc = clone(a.head.state); doc.verificationMethod[0].controller = old; a.append(doc);
    return w.rename('x');
  }, { rules: ['P5.3', 'P5.14'], identity: true });
});
row('T5-043', 'another SCID whose alsoKnownAs lists the author', async (t) => {
  const claims = (a) => { const b = webvh(); b.append({ ...clone(b.head.state), alsoKnownAs: [a.did] }); return b; };
  await refuses(t, 'the author’s own version, signed with the other log’s key', (w, a) => { const b = claims(a); return { entry: w.rename('x', { signWith: b.key }), signers: [b] }; }, { rules: ['P5.14', 'P5.3', 'P5.8'] });
  // Naming a version that only the other log holds: the author's log has no such version, so the entry cannot be checked (P7.8).
  const { author: a, world: w } = start(); const b = claims(a);
  const e = w.rename('x', { ref: { did: a.did, verificationMethod: b.ref().verificationMethod, versionId: b.versionId }, signWith: b.key });
  const r = await t.report(evidence(w, { histories: [a, b] }));
  t.ok(t.label(r, e)?.status !== 'accepted', 'an entry naming the other log’s version was accepted');
});
row('T5-045', 'an author that changes DID method', async (t) => {
  await refuses(t, 'did:webvh to did:vh', (w) => { const b = vh(); return { entry: w.rename('x', { by: b }), signers: [b] }; }, { rules: ['P5.14', 'P5.8'] });
});
row('T5-046', 'an editor entry signed by the author’s method, or not an update', async (t) => {
  await refuses(t, 'the author’s method', (w, a) => { const e = withEditor({ name: true })(w); return { entry: w.rename('x', { by: e, editor: true, sign: (d) => proof(a.key, d, a.ref().verificationMethod) }), signers: [e] }; }, { rules: ['P5.2', 'P5.16'] });
  await refuses(t, 'operation create', (w) => { const e = withEditor({ name: true })(w); return { entry: w.entry((s) => { s.asset.name = 'x'; s.operation = 'create'; }, { by: e, editor: true }), signers: [e] }; }, { rules: ['P5.2', 'P5.16', 'P14.4'] });
});
row('T5-047', 'an editor names an older version than its previous entry', async (t) => {
  await refuses(t, 'an older editor version', (w) => {
    const e = withEditor({ name: true })(w); const old = e.ref(); e.rotate({ ...e.keys, 'key-2': freshKey() });
    w.rename('newer', { by: e, editor: true }); return { entry: w.rename('older', { by: e, editor: true, ref: old }), signers: [e] };
  }, { rules: ['P5.8', 'P5.18'] });
});
const manyGrants = (n) => Array.from({ length: n }, () => grant({ did: webvhLike() }, { name: true }));
let made = 0; const webvhLike = () => `did:webvh:${genesis({ versionId: '{SCID}', n: made++ }, () => ({})).scid}:e.example`;
row('T5-048', 'more grants than the limit', async (t) => {
  const r = await refuses(t, '33 grants', (w) => setGrants(w, ...manyGrants(33)), { rules: ['P5.15', 'P7.7', 'P14.13', 'P14.5'] });
  t.ok(['limit-exceeded', 'invalid'].includes(r.axes.history), `history is ${r.axes.history}`);
});
row('T5-049', 'a grant naming the Original itself', async (t) => {
  await grantRefused(t, 'the Original’s did:og', (w) => [{ did: w.did, name: true, metadata: false, resource: false }]);
  await refuses(t, 'the anchoring sat, in the anchoring entry', (w) => { const did = btcoDid(7_000_000_003); return w.entry((s) => { s.asset.aliases.push(did); s.asset.body = 'none'; s.asset.editors = [{ did, name: true, metadata: false, resource: false }]; }); }, { rules: ['P5.15'] });
});
row('T5-054', 'a grant naming the Original’s did:webvh alias', async (t) => {
  await refuses(t, 'the alias as an editor', (w) => { const alias = webvh().did; w.entry((s) => s.asset.aliases.push(alias)); return setGrants(w, { did: alias, name: true, metadata: false, resource: false }); }, { rules: 'P5.15' });
});
row('T5-056', 'one editor identity at two locations', async (t) => {
  await grantRefused(t, 'the same SCID twice', () => { const e = webvh(); return [grant(e, { name: true }), { ...grant(e, { metadata: true }), did: `did:webvh:${e.scid}:second.example` }]; });
});
/** A real BIP-340 signature over the same hashes, so that only the suite is at fault. */
const bip340 = (secret, doc, verificationMethod) => {
  const options = { type: 'DataIntegrityProof', cryptosuite: 'bip340-jcs-2025', verificationMethod, proofPurpose: 'assertionMethod' };
  const data = concat(sha256(utf8(jcs(options))), sha256(utf8(jcs(doc))));
  return { ...options, proofValue: 'z' + base58.encode(schnorr.sign(data, secret)) };
};
row('T5-059', 'a secp256k1 method and a bip340 proof', async (t) => {
  await refuses(t, 'bip340-jcs-2025', (w, a) => {
    const secret = freshKey('secp').secret; const pub = secp256k1.getPublicKey(secret, true);
    const doc = a.document(a.location, a.keys); doc.verificationMethod[0].publicKeyMultibase = 'z' + base58.encode(concat(Uint8Array.of(0xe7, 1), pub)); a.append(doc);
    return w.rename('x', { ref: a.ref('key-1'), sign: (d) => bip340(secret, d, a.ref('key-1').verificationMethod) });
  }, { rules: ['P5.12', 'P14.8', 'P5.3'], identity: true });
});
row('T5-060', 'VH Log’s own rules do not authorize an entry', async (t) => {
  await refuses(t, 'signed by a key only updateKeys lists', (w) => { const k = freshKey(); return w.rename('x', { parameters: { updateKeys: [k.multikey] }, sign: (d) => proof(k, d, `did:key:${k.multikey}#${k.multikey}`) }); }, { rules: ['P5.5', 'P5.7', 'P14.1', 'P5.3', 'P14.27'] });
  await refuses(t, 'a logVersion parameter', (w) => w.rename('x', { parameters: { logVersion: 'vh-log:1.0' } }), { rules: ['P5.5', 'P5.7', 'P14.1', 'P14.27'] });
});
row('T5-061', 'a did:vh log with fractional seconds', async (t) => {
  const { world } = start({ author: vh({ time: '2026-01-01T00:00:00.500Z' }) });
  const r = await t.report(evidence(world));
  t.axes(r, { identity: 'incomplete' });
  t.diagnostic(r, 'signer-history-missing', { kind: 'signer', id: world.author.did }, 'P5.6');
});
row('T5-062', 'a did:vh log is judged by did:vh’s rules alone', async (t) => {
  const { world } = start({ author: vh() }); world.author.replaceKey(); world.rename('x');
  t.verified(await t.report(evidence(world)), 'a did:vh:1.0 log');
});
