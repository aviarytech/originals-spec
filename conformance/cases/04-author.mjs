// Part 4: the author and the two signatures.
import { rule } from '../lib/harness.mjs';
import { Bitcoin, Chain, clone, didDocument, edKey, jcs, mlKey, Original, prove, spoil, utf8, Website } from '../lib/make.mjs';
import { expect, plain, refused } from './_kit.mjs';

/** Signs with two given proofs, made for the author as it is now. */
const signed = (proofs) => { const a = new Website(); return new Original(a, { proofs: (e) => proofs(e, a) }); };
const both = (e, a) => a.sign(e);
const NOT_PROVEN = ['incomplete', 'invalid']; // the rules leave open which of the two, but it is never verified

// ---------- 4.1 ----------
rule('4.1', 'a website identity', async (t) => { const o = plain(), r = await expect(t, o, 'verified'); t.is(r, 'author.did', o.author.did); t.is(r, 'author.kind', 'website'); });
rule('4.1', 'a Bitcoin identity', async (t) => { const c = new Chain(), o = new Original(new Bitcoin(c)), r = await expect(t, o, 'verified', { bitcoin: c.read() }); t.is(r, 'author.did', o.author.did); t.is(r, 'author.kind', 'bitcoin'); });
rule('4.1', 'an inscription with no DID document still uses up a number', async (t) => {
  const c = new Chain(), sat = 'did:btco:77000'; c.put(sat, { contentType: 'text/plain', body: utf8('hello') });
  const a = new Bitcoin(c, { sat }), o = new Original(a);
  t.equal(a.versionId, `${sat}/1`, 'the suite names version 1'); await expect(t, o, 'verified', { bitcoin: c.read() });
});
rule('4.1', 'a number that belongs to an inscription with no DID document', async (t) => {
  const c = new Chain(), sat = 'did:btco:78000'; c.put(sat, { contentType: 'text/plain', body: utf8('hello') });
  const a = new Bitcoin(c, { sat }), o = new Original(a, { body: (e) => { e.state.author.versionId = `${sat}/0`; } });
  await expect(t, o, 'incomplete', { bitcoin: c.read() });
});
rule('4.1', 'a DID document for another identity on the sat is not a version', async (t) => {
  const c = new Chain(), a = new Bitcoin(c), other = new Bitcoin(c); a.write(didDocument(other.did, other.keys));
  await expect(t, new Original(a, { proofs: other.sign }), NOT_PROVEN, { bitcoin: c.read() });
});
rule('4.1', 'a DID document for another identity changes nothing for the author', async (t) => {
  const c = new Chain(), a = new Bitcoin(c), o = new Original(a), other = new Bitcoin(c); a.write(didDocument(other.did, other.keys)); await expect(t, o, 'verified', { bitcoin: c.read() });
});
rule('4.1', 'an ended website identity goes on: nothing after the end is a version', async (t) => {
  const a = new Website(); a.end(); a.replace(); await expect(t, new Original(a), NOT_PROVEN);
});
rule('4.1', 'an ended Bitcoin identity goes on: nothing after the end is a version', async (t) => {
  const c = new Chain(), a = new Bitcoin(c); a.end(); a.replace(); await expect(t, new Original(a), 'incomplete', { bitcoin: c.read() });
});

// ---------- 4.2 ----------
rule('4.2', 'a later entry that names another author, signed by that author', async (t) => {
  const o = plain(), b = new Website(); o.add((s) => { s.author = { did: b.did, versionId: b.versionId }; }, { by: b }); await expect(t, o, 'invalid', { identities: [o.author, b] });
});
rule('4.2', 'a website identity that moved: the author stays as it was and the proof names the new address', async (t) => {
  const o = plain(); o.author.move('new.example'); o.rename('b');
  t.ok(o.last.proof[0].verificationMethod.includes(':new.example#') && o.last.state.author.did === o.author.did, 'the suite names the key at the new address'); await expect(t, o, 'verified');
});
rule('4.2', 'after a move, an entry whose author is the new address', async (t) => { const o = plain(); o.author.move('new.example'); o.add((s) => { s.author.did = o.author.address; }); await expect(t, o, 'invalid'); });
rule('4.2', 'after a move, a proof that names the key at the old address', async (t) => {
  const o = plain(), a = o.author; a.move('new.example'); o.add(() => {}, { proofs: (e) => a.sign(e).map((_, i) => prove(a.signers[i], e, `${a.did}#${Object.keys(a.keys)[i]}`)) }); await expect(t, o, 'invalid');
});
rule('4.2', 'an author address that the identity’s history never had', async (t) => {
  const a = new Website(), o = new Original(a, { body: (e) => { e.state.author.did = `did:webvh:${a.scid}:elsewhere.example`; } }); await expect(t, o, 'incomplete');
});
rule('4.2', 'an identity version older than an earlier entry named', async (t) => {
  const a = new Website(), old = a.versionId, keys = a.keys; a.list({ ...keys, 'key-9': edKey() }); const o = new Original(a);
  o.add((s) => { s.author.versionId = old; }); await expect(t, o, 'invalid');
});
rule('4.2', 'an older version of a Bitcoin identity than an earlier entry named', async (t) => {
  const c = new Chain(), a = new Bitcoin(c); a.list({ ...a.keys, 'key-9': edKey() }); const o = new Original(a); o.add((s) => { s.author.versionId = a.at(1); }); await expect(t, o, 'invalid', { bitcoin: c.read() });
});

// ---------- 4.3 ----------
rule('4.3', 'the two proofs in the other order', async (t) => { await expect(t, signed((e, a) => both(e, a).reverse()), 'verified'); });
refused('4.3', [
  ['only the Ed25519 proof', () => signed((e, a) => both(e, a).slice(0, 1))],
  ['only the ML-DSA-44 proof', () => signed((e, a) => both(e, a).slice(1))],
  ['no proofs', () => signed(() => [])],
  ['one proof that is not in a list', () => signed((e, a) => both(e, a)[0])],
  ['the Ed25519 proof twice', () => signed((e, a) => [both(e, a)[0], both(e, a)[0]])],
  ['the ML-DSA-44 proof twice', () => signed((e, a) => { const p = both(e, a)[1]; return [p, p]; })],
  ['a third proof', () => signed((e, a) => [...both(e, a), both(e, a)[0]])],
  ['a third proof of another kind', () => signed((e, a) => [...both(e, a), { ...both(e, a)[0], cryptosuite: 'eddsa-rdfc-2022' }])],
  ['a proof with one more member', () => signed((e, a) => [prove(a.ed, e, a.id(a.ed), { created: '2026-02-01T00:00:00Z' }), both(e, a)[1]])],
  ['a proof for another purpose', () => signed((e, a) => [prove(a.ed, e, a.id(a.ed), { proofPurpose: 'authentication' }), both(e, a)[1]])],
  ['an ML-DSA-44 proof for another purpose', () => signed((e, a) => [both(e, a)[0], prove(a.pq, e, a.id(a.pq), { proofPurpose: 'authentication' })])],
  ['a proof of another type', () => signed((e, a) => [prove(a.ed, e, a.id(a.ed), { type: 'Ed25519Signature2020' }), both(e, a)[1]])],
  ['a proof that names its key by a number', () => signed((e, a) => [prove(a.ed, e, 1), both(e, a)[1]])],
  ['a signature that is a list', () => signed((e, a) => { const [x, y] = both(e, a); return [{ ...x, proofValue: [x.proofValue] }, y]; })],
  ['a proof without its purpose', () => signed((e, a) => { const [x, y] = both(e, a), { proofPurpose, ...rest } = x; return [rest, y]; })],
  ['an Ed25519 signature called by another suite', () => signed((e, a) => [prove(a.ed, e, a.id(a.ed), { cryptosuite: 'eddsa-rdfc-2022' }), both(e, a)[1]])],
]);

// ---------- 4.4 ----------
/** An author whose document is edited by hand. */
const author = (document) => new Website({ document });
refused('4.4', [
  ['check 2: a key that is not in the document', () => { const x = edKey(); return signed((e, a) => [prove(x, e, `${a.did}#key-7`), both(e, a)[1]]); }],
  ['check 2: an ML-DSA-44 key that is not in the document', () => { const x = mlKey(); return signed((e, a) => [both(e, a)[0], prove(x, e, `${a.did}#pq-7`)]); }],
  ['check 2: a key that another identity controls', () => new Original(author((d) => { d.verificationMethod[0].controller = 'did:web:other.example'; return d; }))],
  ['check 2: an ML-DSA-44 key that another identity controls', () => new Original(author((d) => { d.verificationMethod[1].controller = 'did:web:other.example'; return d; }))],
  ['check 2: a key without a controller', () => new Original(author((d) => { delete d.verificationMethod[0].controller; return d; }))],
  ['check 3: a key listed for another use only', () => new Original(author((d) => { d.authentication = [d.assertionMethod[0]]; d.assertionMethod = [d.assertionMethod[1]]; return d; }))],
  ['check 3: an ML-DSA-44 key listed for another use only', () => new Original(author((d) => { d.authentication = [d.assertionMethod[1]]; d.assertionMethod = [d.assertionMethod[0]]; return d; }))],
  ['check 3: a key listed for no use', () => new Original(author((d) => { delete d.assertionMethod; return d; }))],
  ['check 4: a key that also controls the identity’s log', () => { const k = edKey(); return new Original(new Website({ update: k, keys: { 'key-1': k, 'pq-1': mlKey() } })); }],
  ['check 5: a changed Ed25519 signature', () => signed((e, a) => { const [x, y] = both(e, a); return [spoil(x), y]; })],
  ['check 5: a changed ML-DSA-44 signature', () => signed((e, a) => { const [x, y] = both(e, a); return [x, spoil(y)]; })],
  ['check 5: an Ed25519 signature by another key', () => { const x = edKey(); return signed((e, a) => [prove(x, e, a.id(a.ed)), both(e, a)[1]]); }],
  ['check 5: an ML-DSA-44 signature by another key', () => { const x = mlKey(); return signed((e, a) => [both(e, a)[0], prove(x, e, a.id(a.pq))]); }],
  ['check 5: an Ed25519 signature that names the author’s other Ed25519 key', () => {
    const a = new Website({ keys: { 'key-1': edKey(), 'pq-1': mlKey(), 'key-2': edKey() } }); return new Original(a, { proofs: (e) => [prove(a.keys['key-2'], e, `${a.did}#key-1`), a.sign(e)[1]] });
  }],
  ['check 5: an ML-DSA-44 signature that names the author’s other ML-DSA-44 key', () => {
    const a = new Website({ keys: { 'key-1': edKey(), 'pq-1': mlKey(), 'pq-2': mlKey() } }); return new Original(a, { proofs: (e) => [a.sign(e)[0], prove(a.keys['pq-2'], e, `${a.did}#pq-1`)] });
  }],
  ['check 5: a signature over another entry', () => signed((e, a) => both({ ...e, state: { ...e.state, name: 'Another' } }, a))],
  ['check 5: a signature whose options were changed afterwards', () => {
    const k = edKey(), a = new Website({ keys: { 'key-1': k, 'pq-1': mlKey(), 'key-2': k } }); // one key under two names, so only the signed name differs
    return new Original(a, { proofs: (e) => { const [x, y] = [prove(k, e, `${a.did}#key-1`), prove(a.keys['pq-1'], e, `${a.did}#pq-1`)]; return [{ ...x, verificationMethod: `${a.did}#key-2` }, y]; } });
  }],
  ['check 5: an ML-DSA-44 key named by the Ed25519 proof', () => signed((e, a) => [prove(a.ed, e, a.id(a.pq)), both(e, a)[1]])],
]);
rule('4.4', 'check 1: an identity version that ends the identity', async (t) => { // 4.4 refuses the entry, and 4.5 says an ended identity can only be incomplete
  const a = new Website(); a.end(); await expect(t, new Original(a), NOT_PROVEN, {}, 'a website identity');
  const c = new Chain(), b = new Bitcoin(c); b.end(); await expect(t, new Original(b), NOT_PROVEN, { bitcoin: c.read() }, 'a Bitcoin identity');
});
rule('4.4', 'a key written in the list of signing keys itself', async (t) => {
  for (const n of [0, 1]) await expect(t, new Original(author((d) => { d.assertionMethod[n] = d.verificationMethod.splice(n, 1)[0]; return d; })), 'verified', {}, ['the Ed25519 key', 'the ML-DSA-44 key'][n]);
});
rule('4.4', 'check 1: a history that is broken only after that version', async (t) => {
  const a = new Website(), o = new Original(a), id = a.versionId; a.add(didDocument(a.did, a.keys), {}, (e) => a.seal(e, edKey('not the update key')));
  const r = await expect(t, o, 'verified'); t.ok(id === o.last.state.author.versionId, 'the entry names version 1'); t.is(r, 'identity.version', id);
});
rule('4.4', 'check 1: a history that is broken at that version', async (t) => {
  const a = new Website(); a.add(didDocument(a.did, a.keys), {}, (e) => a.seal(e, edKey('not the update key'))); await expect(t, new Original(a), NOT_PROVEN);
});
rule('4.4', 'check 1: a history whose first entry was changed', async (t) => {
  const a = new Website(), o = new Original(a), forged = clone(a.entries); forged[0].state.verificationMethod[0].publicKeyMultibase = edKey().multikey;
  await expect(t, o, NOT_PROVEN, { identities: [utf8(jcs(forged[0]) + '\n')] });
});
rule('4.4', 'a key of another identity, whose history the reader holds too', async (t) => {
  const a = new Website(), b = new Website(); await expect(t, new Original(a, { proofs: b.sign }), 'invalid', { identities: [a, b] });
});
rule('4.4', 'the history of someone else, handed over as the author’s', async (t) => {
  const a = new Website(), b = new Website(); // b signs, and names its own version, but the entry says a
  const o = new Original(a, { proofs: b.sign, body: (e) => { e.state.author.versionId = b.versionId; } });
  await expect(t, o, NOT_PROVEN, { identities: [b] }, 'only the other history'); await expect(t, o, NOT_PROVEN, { identities: [a, b] }, 'both histories');
});
rule('4.4', 'someone else’s history that calls itself the author', async (t) => {
  const a = new Website(), b = new Website({ document: (d) => JSON.parse(JSON.stringify(d).replaceAll(d.id, a.did)) });
  b.did = a.did; const proofs = (e) => [prove(b.ed, e, `${a.did}#key-1`), prove(b.pq, e, `${a.did}#pq-1`)];
  const o = new Original(a, { proofs, body: (e) => { e.state.author.versionId = b.versionId; } });
  await expect(t, o, NOT_PROVEN, { identities: [b] }, 'only the false history'); await expect(t, o, NOT_PROVEN, { identities: [a, b] }, 'both histories');
});
rule('4.4', 'someone else’s Bitcoin identity', async (t) => {
  const c = new Chain(), a = new Bitcoin(c), b = new Bitcoin(c); await expect(t, new Original(a, { proofs: b.sign }), 'invalid', { bitcoin: c.read() });
});
rule('4.4', 'the identity version that an entry names decides, not the newest', async (t) => {
  const o = plain(); o.author.replace();
  o.rename('b'); await expect(t, o, 'verified'); // entry 1 by the first keys, entry 2 by the new ones
  const p = plain(), first = p.author.versionId; p.author.replace(); p.add((s) => { s.author.versionId = first; });
  await expect(t, p, 'invalid', {}, 'new keys under the old version');
});

// ---------- 4.5 ----------
for (const [which, words] of [['both', 'both keys'], ['ed', 'only the Ed25519 key'], ['pq', 'only the ML-DSA-44 key']]) rule('4.5', `the last entry’s keys: ${words} replaced since`, async (t) => {
  const o = plain(); await expect(t, o, 'verified', {}, 'before the change'); o.author.replace(which); await expect(t, o, 'incomplete', {}, 'after it');
  await expect(t, o, 'verified', { identities: [o.author.log(1)] }, 'for a reader that does not hold the newer version');
  o.add(); await expect(t, o, 'verified', {}, 'after one more entry by the new keys');
});
rule('4.5', 'keys that a newer version still lists', async (t) => { const o = plain(); o.author.list({ ...o.author.keys, 'key-9': edKey() }); await expect(t, o, 'verified'); });
rule('4.5', 'an author identity that has ended since', async (t) => { const o = plain(); o.author.end(); await expect(t, o, 'incomplete'); });
rule('4.5', 'a Bitcoin identity whose keys were replaced since', async (t) => {
  const c = new Chain(), o = new Original(new Bitcoin(c)); o.author.replace(); await expect(t, o, 'incomplete', { bitcoin: c.read() }); o.add(); await expect(t, o, 'verified', { bitcoin: c.read() }, 'after one more entry');
});
rule('4.5', 'two histories of the identity that disagree', async (t) => {
  const a = new Website(), o = new Original(a), b = a.fork(1); a.list({ ...a.keys, 'key-8': edKey() }); b.list({ ...b.keys, 'key-9': edKey() });
  const r = await expect(t, o, 'incomplete', { identities: [a, b] }); t.warns(r, 'histories-disagree');
});
rule('4.5', 'two histories of which one is the start of the other', async (t) => {
  const o = plain(); o.author.list({ ...o.author.keys, 'key-8': edKey() }); const r = await expect(t, o, 'verified', { identities: [o.author.log(1), o.author] }); t.warns(r, 'histories-disagree', false);
});
rule('4.5', 'an identity history the reader does not hold', async (t) => { await expect(t, plain(), 'incomplete', { identities: [] }); });
rule('4.5', 'an identity version newer than the history the reader holds', async (t) => { const o = plain(); o.author.replace(); o.add(); await expect(t, o, 'incomplete', { identities: [o.author.log(1)] }); });
