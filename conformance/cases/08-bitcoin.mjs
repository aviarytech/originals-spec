// Part 8 and 12.1: what counts on Bitcoin.
import { rule } from '../lib/harness.mjs';
import { base58, Bitcoin, cbor, Chain, clone, edKey, freshSat, Original, spoil, utf8, Website } from '../lib/make.mjs';
import { named, onChain, plain } from './_kit.mjs';

const text = utf8('Harbor at dawn');
const damaged = (e) => { const c = clone(e); c.proof[0] = spoil(c.proof[0]); return c; };

// ---------- 8.1 ----------
rule('8.1', 'a sat named in the first entry', async (t) => { const { chain, o } = named(); const r = await onChain(t, chain, o, { version: o.last.versionId }); t.is(r, 'bitcoin', null); t.warns(r, 'not-on-bitcoin'); });
rule('8.1', 'a sat named in a later entry', async (t) => { const o = plain(), c = new Chain(); o.sat(freshSat()); await onChain(t, c, o); });
rule('8.1', 'a sat that a later entry changes', async (t) => { const { chain, o } = named(); o.sat(freshSat()); await onChain(t, chain, o, { result: 'invalid' }); });
rule('8.1', 'the sat of the author’s own identity', async (t) => { const c = new Chain(), a = new Bitcoin(c); await onChain(t, c, named({ chain: c, author: a, sat: a.did }).o, { result: 'invalid' }); });
rule('8.1', 'a Bitcoin identity on another network than the sat', async (t) => {
  const c = new Chain(); for (const [author, sat] of [['main', 'regtest'], ['regtest', 'main'], ['signet', 'testnet']]) await onChain(t, c, named({ chain: c, author: new Bitcoin(c, { network: author }), sat: freshSat(sat) }).o, { result: 'invalid', what: `${author} and ${sat}` });
});
rule('8.1', 'a Bitcoin identity and a sat on one test network', async (t) => { const { chain, o, sat } = named({ bitcoin: true, network: 'signet' }); chain.inscribe(sat, o.entries); const r = await onChain(t, chain, o); t.is(r, 'bitcoin.sat', sat); });

// ---------- 8.2 ----------
for (const bitcoin of [false, true]) rule('8.2', `an anchored log, by a ${bitcoin ? 'Bitcoin' : 'website'} identity`, async (t) => {
  const { chain, o, sat } = named({ bitcoin }); chain.inscribe(sat, o.entries); const r = await onChain(t, chain, o, { version: o.last.versionId }); t.is(r, 'bitcoin.sat', sat); t.warns(r, 'not-on-bitcoin', false);
});
rule('8.2', 'an anchor that also holds the file', async (t) => { const { chain, o, sat } = named({ file: text }); chain.inscribe(sat, o.entries, { body: text }); t.is(await onChain(t, chain, o), 'bitcoin.sat', sat); });

// ---------- 8.3, 12.1 ----------
/** One faulty inscription, then a good one: the good one must be the first that counts. */
const skips = (id, title, bad, options) => rule(id, `does not count: ${title}`, async (t) => {
  const { chain, o, sat } = named({ file: text, ...options }); await bad({ chain, o, sat });
  t.is(await onChain(t, chain, o, { what: 'the faulty one alone' }), 'bitcoin', null, 'the faulty one alone');
  const good = chain.inscribe(sat, o.entries), r = await onChain(t, chain, o, { what: 'with a good one after it' }); t.is(r, 'bitcoin.sat', sat); t.is(r, 'bitcoin.confirmations', chain.read().tip - good.block + 1);
});
const withFields = (fields, body) => ({ chain, o, sat }) => chain.inscribe(sat, o.entries, { fields, body });
skips('12.1', 'another metaprotocol', withFields({ metaprotocol: 'OG' }));
skips('12.1', 'no metaprotocol', withFields({ metaprotocol: null }));
skips('12.1', 'no metadata', withFields({ metadata: null }));
for (const tag of ['pointer', 'parent', 'delegate', 'content encoding']) skips('12.1', `a ${tag}`, withFields({ others: [tag] }));
skips('12.1', 'a body that is not the file', withFields({ body: utf8('Harbor at dusk') }, text));
skips('12.1', 'a body of another type than the file', withFields({ contentType: 'text/html' }, text));
skips('12.1', 'a body without a content type', withFields({ contentType: null }, text));
skips('12.1', 'a content type without a body', withFields({ contentType: 'text/plain' }));
skips('12.1', 'one more member beside the entries', ({ chain, o, sat }) => chain.inscribe(sat, [], { fields: { metadata: cbor({ entries: clone(o.entries), note: 'x' }) } }));
skips('12.1', 'entries that are not a list', ({ chain, o, sat }) => chain.inscribe(sat, [], { fields: { metadata: cbor({ entries: clone(o.last) }) } }));
rule('12.1', 'a good change in an inscription that is not an Originals inscription', async (t) => {
  const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); const first = o.last, b = o.rename('b');
  for (const metaprotocol of [null, 'brc-20', 'Og', 'og ']) chain.inscribe(sat, [b], { fields: { metaprotocol } });
  await onChain(t, chain, o, { version: first.versionId }); chain.inscribe(sat, [b]); await onChain(t, chain, o, { version: b.versionId, what: 'with the right metaprotocol' });
});
skips('12.1', 'no entries', ({ chain, sat }) => chain.inscribe(sat, []));
skips('8.3', 'an entry with a changed Ed25519 signature', ({ chain, o, sat }) => chain.inscribe(sat, [damaged(o.last)]));
skips('8.3', 'an entry with a changed ML-DSA-44 signature', ({ chain, o, sat }) => { const e = clone(o.last); e.proof[1] = spoil(e.proof[1]); chain.inscribe(sat, [e]); });
skips('8.3', 'an entry with one signature', ({ chain, o, sat }) => { const e = clone(o.last); e.proof.pop(); chain.inscribe(sat, [e]); });
skips('8.3', 'an entry changed after it was signed', ({ chain, o, sat }) => { const e = clone(o.last); e.state.name = 'x'; chain.inscribe(sat, [e]); });
skips('8.3', 'an entry with one more member', ({ chain, o, sat }) => chain.inscribe(sat, [{ ...o.last, note: 'x' }]));
skips('8.3', 'a log by a method this specification does not define', ({ chain, o, sat }) => chain.inscribe(sat, new Original(o.author, { state: { btc: sat }, body: (e) => { e.parameters.method = 'og:9.9'; } }).entries));
skips('8.3', 'a file whose size is not the one in the entry', ({ chain, o, sat }) => chain.inscribe(sat, o.entries, { body: text }), { body: (e) => { e.state.resource.size += 1; } });
skips('8.3', 'entries that start with the second', ({ chain, o, sat }) => { chain.inscribe(sat, [o.rename('b', { push: false })]); });
skips('8.3', 'a log that ends with a broken entry', ({ chain, o, sat }) => chain.inscribe(sat, [o.last, damaged(o.rename('b', { push: false }))]));
rule('8.3', 'a body names the last entry’s file, not an earlier one', async (t) => {
  const { chain, o, sat } = named({ file: text }); o.file(utf8('noon')); chain.inscribe(sat, o.entries, { body: text, fields: { contentType: 'text/plain' } }); t.is(await onChain(t, chain, o), 'bitcoin', null);
  chain.inscribe(sat, o.entries, { body: utf8('noon') }); t.is(await onChain(t, chain, o), 'bitcoin.sat', sat);
});
rule('8.3', 'a log on a sat that it does not name', async (t) => { const { chain, o } = named(); chain.inscribe(freshSat(), o.entries); t.is(await onChain(t, chain, o), 'bitcoin', null); });
rule('8.3', 'a log whose last entry names no sat', async (t) => {
  const o = plain(), c = new Chain(), sat = freshSat(); c.inscribe(sat, o.entries); o.sat(sat); t.is(await onChain(t, c, o), 'bitcoin', null, 'only the log without the sat');
  c.inscribe(sat, o.entries); t.is(await onChain(t, c, o, { version: o.last.versionId }), 'bitcoin.sat', sat);
});
rule('8.3', 'a change that carries on from the last entry that counted', async (t) => { const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); chain.inscribe(sat, [o.rename('b')]); chain.inscribe(sat, [o.rename('c'), o.rename('d')]); await onChain(t, chain, o, { version: o.last.versionId, log: [o.entries[0]] }); });
rule('8.3', 'an inscription that repeats an entry that counted', async (t) => {
  const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); chain.inscribe(sat, o.entries); o.rename('b'); chain.inscribe(sat, o.entries);
  await onChain(t, chain, o, { version: o.entries[0].versionId, what: 'the whole log again, with a new entry' }); chain.inscribe(sat, [o.last]); await onChain(t, chain, o, { version: o.last.versionId, what: 'the new entry alone' });
});
rule('8.3', 'an inscription that skips an entry', async (t) => { const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); const b = o.rename('b'), c = o.rename('c'); chain.inscribe(sat, [c]); await onChain(t, chain, o, { version: o.entries[0].versionId }); chain.inscribe(sat, [b]); await onChain(t, chain, o, { version: b.versionId, what: 'the skipped entry later' }); });
rule('8.3', 'two changes to the same entry: the first in chain order wins, whatever the dates', async (t) => {
  const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); const early = o.rename('early', { push: false }), late = o.rename('late', { push: false });
  chain.inscribe(sat, [late]); chain.inscribe(sat, [early]); await onChain(t, chain, o, { version: late.versionId }); await onChain(t, chain, o, { log: [o.last, early], version: late.versionId, what: 'asked about the one that lost' });
});
rule('8.3', 'chain order is block, then transaction, then place in it', async (t) => {
  for (const [first, second] of [[{ block: 900_001, tx: 5, index: 5 }, { block: 900_002, tx: 0, index: 0 }], [{ block: 900_001, tx: 2, index: 5 }, { block: 900_001, tx: 10, index: 0 }], [{ block: 900_001, tx: 2, index: 2 }, { block: 900_001, tx: 2, index: 10 }]]) {
    const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); const a = o.rename('a', { push: false }), b = o.rename('b', { push: false });
    chain.inscribe(sat, [b], second); chain.inscribe(sat, [a], first); await onChain(t, chain, o, { version: a.versionId });
  }
});
rule('8.3', 'nothing counts after the entry that ended the Original', async (t) => { const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); const end = o.end(); chain.inscribe(sat, [end]); chain.inscribe(sat, [o.rename('b')]); await onChain(t, chain, o, { version: end.versionId }); });
rule('8.3', 'a sat belongs to the first Original that counted on it', async (t) => {
  const a = named(), b = named({ chain: a.chain, sat: a.sat }); a.chain.inscribe(a.sat, a.o.entries); a.chain.inscribe(a.sat, b.o.entries);
  const identities = [a.author, b.author]; t.is(await onChain(t, a.chain, a.o, { identities }), 'bitcoin.sat', a.sat); const r = await onChain(t, a.chain, b.o, { identities, what: 'the second Original' }); t.is(r, 'bitcoin', null); t.warns(r, 'sat-taken');
});
rule('8.3', 'other inscriptions on the sat change nothing', async (t) => {
  const { chain, o, sat } = named(); chain.put(sat, { contentType: 'text/plain', body: text }); chain.inscribe(sat, o.entries); chain.put(sat, { contentType: 'image/png', body: text, others: ['parent'] }); chain.put(sat, { metaprotocol: 'brc-20', metadata: cbor({ entries: [] }) });
  chain.inscribe(sat, [o.rename('b')]); await onChain(t, chain, o, { version: o.last.versionId });
});

// ---------- 8.4 ----------
rule('8.4', 'a Bitcoin identity version made after the inscription', async (t) => {
  const { chain, o, sat, author } = named({ bitcoin: true }), old = o.entries[0]; chain.inscribe(sat, [old]); const block = chain.block + 1;
  author.replace({ block: block + 1 }); o.rename('b'); chain.inscribe(sat, [o.last], { block }); await onChain(t, chain, o, { version: old.versionId }); chain.inscribe(sat, [o.last]); await onChain(t, chain, o, { version: o.last.versionId, what: 'inscribed again after it' });
});
rule('8.4', 'a Bitcoin identity version in the same block goes by its place there', async (t) => {
  for (const [identity, entry, counts] of [[{ tx: 1 }, { tx: 2 }, true], [{ tx: 2 }, { tx: 1 }, false], [{ tx: 1, index: 0 }, { tx: 1, index: 1 }, true], [{ tx: 1, index: 1 }, { tx: 1, index: 0 }, false]]) {
    const { chain, o, sat, author } = named({ bitcoin: true }); chain.inscribe(sat, o.entries); const block = chain.block + 1, first = o.last; author.replace({ block, ...identity }); o.rename('b'); chain.inscribe(sat, [o.last], { block, ...entry });
    await onChain(t, chain, o, { version: (counts ? o.last : first).versionId, what: jsonOf(identity, entry) });
  }
});
rule('8.4', 'with a Bitcoin identity, a key removed before the inscription', async (t) => {
  const { chain, o, sat, author } = named({ bitcoin: true }); chain.inscribe(sat, o.entries); const first = o.last, late = o.rename('b', { push: false }); author.replace(); chain.inscribe(sat, [late]);
  await onChain(t, chain, o, { version: first.versionId }); const now = o.rename('c'); chain.inscribe(sat, [now]); await onChain(t, chain, o, { version: now.versionId, what: 'a change by the new key' });
});
rule('8.4', 'with a Bitcoin identity, a key removed before the anchor', async (t) => { const { chain, o, sat, author } = named({ bitcoin: true }); author.replace(); chain.inscribe(sat, o.entries); t.is(await onChain(t, chain, o, { result: 'incomplete' }), 'bitcoin', null); });
rule('8.4', 'with a Bitcoin identity, a key removed after the inscription', async (t) => { const { chain, o, sat, author } = named({ bitcoin: true }); chain.inscribe(sat, o.entries); author.replace(); t.is(await onChain(t, chain, o), 'bitcoin.sat', sat); });
rule('8.4', 'a Bitcoin identity that ended before the inscription', async (t) => { const { chain, o, sat, author } = named({ bitcoin: true }); author.end(); chain.inscribe(sat, o.entries); t.is(await onChain(t, chain, o, { result: 'incomplete' }), 'bitcoin', null); });
for (const how of ['replace', 'end']) rule('8.4', `with a website identity, a key gone since: ${how === 'end' ? 'the identity ended' : 'replaced'}`, async (t) => {
  const { chain, o, sat, author } = named(); chain.inscribe(sat, o.entries); t.warns(await onChain(t, chain, o), 'key-removed', false, 'before'); author[how]();
  const r = await onChain(t, chain, o); t.is(r, 'bitcoin.sat', sat); if (how === 'replace') t.warns(r, 'key-removed');
});
rule('4.4', 'on Bitcoin, an entry that names the version that ended a website identity', async (t) => {
  const { chain, o, sat, author } = named(); chain.inscribe(sat, o.entries); const first = o.last; author.end(); chain.inscribe(sat, [o.rename('b')]); await onChain(t, chain, o, { version: first.versionId });
});
rule('4.5', 'on Bitcoin, two histories of the identity that disagree', async (t) => {
  const { chain, o, sat, author } = named(), b = author.fork(1); chain.inscribe(sat, o.entries); author.list({ ...author.keys, 'key-8': edKey() }); b.list({ ...b.keys, 'key-9': edKey() });
  const r = await onChain(t, chain, o, { identities: [author, b] }); t.is(r, 'bitcoin.sat', sat); t.warns(r, 'histories-disagree');
});
rule('8.4', 'with a website identity, one more entry by the new key', async (t) => { const { chain, o, sat, author } = named(); chain.inscribe(sat, o.entries); author.replace(); chain.inscribe(sat, [o.add()]); t.warns(await onChain(t, chain, o, { version: o.last.versionId }), 'key-removed', false); });

// ---------- 8.5 ----------
/** Two branches of one Original, each naming a sat of its own. */
function rivals({ author = new Website(), chain = new Chain(), networks = ['main', 'main'], ...options } = {}) {
  const o = new Original(author, options), sats = networks.map((n) => freshSat(n)), logs = sats.map((s) => [o.last, o.sat(s, { push: false })]);
  return { chain, author, o, sats, logs, claim: (n, at) => chain.inscribe(sats[n], logs[n], at) };
}
rule('8.5', 'two sats claim one Original: the claim that counted first wins', async (t) => {
  const { chain, o, sats, logs, claim } = rivals(); claim(1); claim(0);
  for (const n of [0, 1]) { const r = await onChain(t, chain, o, { log: logs[n], version: logs[1][1].versionId, what: `asked with copy ${n + 1}` }); t.is(r, 'bitcoin.sat', sats[1]); }
});
rule('8.5', 'a claim counts from the inscription that passes every check', async (t) => {
  const { chain, o, sats, logs, claim } = rivals(); chain.inscribe(sats[0], [logs[0][0], damaged(logs[0][1])]); claim(1); claim(0);
  t.is(await onChain(t, chain, o, { log: logs[0] }), 'bitcoin.sat', sats[1]);
});
rule('8.5', 'the search for other claims', async (t) => {
  const { chain, o, logs, claim } = rivals(); claim(0); t.warns(await onChain(t, chain, o, { log: logs[0], read: { searched: false } }), 'not-searched'); t.warns(await onChain(t, chain, o, { log: logs[0] }), 'not-searched', false);
});
rule('8.5', 'an earlier claim that cannot be checked yet', async (t) => {
  const { chain, o, author } = rivals(), early = author.log(), a = freshSat(), b = freshSat();
  author.list({ ...author.keys, 'key-9': edKey() }); const hidden = [o.last, o.add((s) => { s.btc = a; }, { push: false })];
  const shown = [o.last, o.add((s) => { s.btc = b; s.author.versionId = author.at(1); }, { push: false })];
  chain.inscribe(a, hidden); chain.inscribe(b, shown);
  const r = await onChain(t, chain, o, { log: shown, identities: [early], sale: b }); t.is(r, 'bitcoin.sat', b); t.warns(r, 'claim-unchecked'); t.is(r, 'buyer', false);
  const s = await onChain(t, chain, o, { log: shown, sale: b, what: 'once the identity version is found' }); t.is(s, 'bitcoin.sat', a); t.is(s, 'buyer', false);
});
rule('8.5', 'an inscription that could never be the first claim', async (t) => {
  // Reading sat `a` stops early, at an identity version of someone else that is missing. What follows there names our Original, but is no claim on it.
  for (const how of ['the sat already belongs to another Original', 'the inscription is not an Originals inscription']) {
    const { chain, o, author } = rivals(), a = freshSat(), b = freshSat(), other = new Website(), theirs = new Original(other, { state: { btc: a } }), early = other.log(), taken = how.includes('belongs');
    if (taken) chain.inscribe(a, theirs.entries); other.replace(); chain.inscribe(a, taken ? [theirs.rename('b')] : new Original(other, { state: { btc: a } }).entries);
    chain.inscribe(a, [o.last, o.sat(a, { push: false })], { fields: { metaprotocol: taken ? 'og' : null } }); const mine = [o.last, o.sat(b, { push: false })]; chain.inscribe(b, mine);
    const r = await onChain(t, chain, o, { log: mine, identities: [author, early], sale: b, what: how }); t.is(r, 'bitcoin.sat', b, how); t.warns(r, 'claim-unchecked', false, how); t.is(r, 'buyer', true, how);
  }
});
rule('8.5', 'a claim that is later and cannot be checked', async (t) => {
  const { chain, o, author } = rivals(), early = author.log(), a = freshSat(), b = freshSat();
  const shown = [o.last, o.add((s) => { s.btc = b; }, { push: false })]; author.list({ ...author.keys, 'key-9': edKey() }); const hidden = [o.last, o.add((s) => { s.btc = a; }, { push: false })];
  chain.inscribe(b, shown); chain.inscribe(a, hidden); const r = await onChain(t, chain, o, { log: shown, identities: [early], sale: b }); t.is(r, 'bitcoin.sat', b); t.warns(r, 'claim-unchecked', false); t.is(r, 'buyer', true);
});

// ---------- 8.6 ----------
rule('8.6', 'reading stops at an identity version that is missing', async (t) => {
  const { chain, o, sat, author } = named(), first = o.last; chain.inscribe(sat, [first]); const early = author.log(), other = o.rename('other', { push: false });
  author.replace(); chain.inscribe(sat, [o.rename('b')]); chain.inscribe(sat, [other]); // the third would count if the second were skipped
  const r = await onChain(t, chain, o, { result: 'incomplete', version: first.versionId, identities: [early] }); t.is(r, 'bitcoin.sat', sat); await onChain(t, chain, o, { version: o.last.versionId, what: 'with the version' });
});
const missing = (title, spoiled) => rule('8.6', `a missing identity version does not stop at an inscription that fails anyway: ${title}`, async (t) => {
  const { chain, o, sat, author } = named({ file: text }), first = o.last; chain.inscribe(sat, [first]); const early = author.log(), b = o.rename('b', { push: false }); author.replace();
  spoiled({ chain, sat, o, first }); chain.inscribe(sat, [b]); await onChain(t, chain, o, { version: b.versionId, identities: [early] });
});
missing('it does not carry on', ({ chain, sat, o, first }) => { const x = o.rename('x', { push: false }); chain.inscribe(sat, [first, x]); });
missing('its hash is wrong', ({ chain, sat, o }) => { const x = o.rename('x', { push: false }); chain.inscribe(sat, [{ ...x, state: { ...x.state, name: 'y' } }]); });
missing('it changes the sat', ({ chain, sat, o }) => chain.inscribe(sat, [o.sat(freshSat(), { push: false })]));
missing('it has a wrong body', ({ chain, sat, o }) => chain.inscribe(sat, [o.rename('x', { push: false })], { body: utf8('dusk') }));
missing('it has a pointer', ({ chain, sat, o }) => chain.inscribe(sat, [o.rename('x', { push: false })], { fields: { others: ['pointer'] } }));
missing('it has one signature', ({ chain, sat, o }) => chain.inscribe(sat, [o.rename('x', { push: false, after: (e) => { e.proof.pop(); } })]));
missing('a signature is too short', ({ chain, sat, o }) => chain.inscribe(sat, [o.rename('x', { push: false, after: (e) => { e.proof[0].proofValue = `z${base58.encode(new Uint8Array(63).fill(7))}`; } })]));
rule('8.6', 'an anchor whose identity version is missing', async (t) => {
  const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); const r = await onChain(t, chain, o, { result: 'incomplete', identities: [] }); t.is(r, 'bitcoin', null);
});
rule('8.6', 'a Bitcoin identity version that does not exist', async (t) => {
  const { chain, o, sat, author } = named({ bitcoin: true }), first = o.last; chain.inscribe(sat, [first]); chain.inscribe(sat, [o.add((s) => { s.author.versionId = `${author.did}/7`; }, { push: false })]);
  await onChain(t, chain, o, { version: first.versionId }); chain.inscribe(sat, [o.rename('b')]); await onChain(t, chain, o, { version: o.last.versionId, what: 'the next one counts' });
});
rule('8.6', 'a Bitcoin identity whose sat could not be read', async (t) => { const { chain, o, sat, author } = named({ bitcoin: true }); chain.inscribe(sat, o.entries); await onChain(t, chain, o, { result: 'incomplete', read: { unread: [author.did] } }); });
rule('8.6', 'the same, asked with a copy that is damaged', async (t) => {
  const { chain, o, sat, author } = named({ bitcoin: true }), log = [{ ...o.last, state: { ...o.last.state, name: 'x' } }]; await onChain(t, chain, o, { log, result: 'invalid', what: 'before the log is on Bitcoin' });
  chain.inscribe(sat, o.entries); await onChain(t, chain, o, { log, result: 'incomplete', read: { unread: [author.did] }, what: 'the author’s sat could not be read' }); await onChain(t, chain, o, { log, version: o.last.versionId, what: 'everything was read' });
});

// ---------- 8.7, 8.8 ----------
rule('8.7', 'a change that was signed and never inscribed', async (t) => { const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); const first = o.last; o.rename('b'); const r = await onChain(t, chain, o, { version: first.versionId }); t.warns(r, 'copy-not-counted'); chain.inscribe(sat, [o.last]); t.warns(await onChain(t, chain, o, { version: o.last.versionId, what: 'inscribed later' }), 'copy-not-counted', false); });
rule('8.8', 'one confirmation counts, and a block that is not there does not', async (t) => {
  const { chain, o, sat } = named(), i = chain.inscribe(sat, o.entries); const r = await onChain(t, chain, o, { read: { tip: i.block } }); t.is(r, 'bitcoin.sat', sat); t.is(r, 'bitcoin.confirmations', 1);
  t.is(await onChain(t, chain, o, { read: { tip: i.block - 1 }, what: 'one block earlier' }), 'bitcoin', null);
});
rule('8.8', 'a block that was replaced', async (t) => { const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); const first = o.last, b = o.rename('b', { push: false }), c = o.rename('c', { push: false }), i = chain.inscribe(sat, [b]); await onChain(t, chain, o, { version: b.versionId }); chain.inscriptions.splice(chain.inscriptions.indexOf(i), 1); await onChain(t, chain, o, { version: first.versionId, what: 'without it' }); chain.inscribe(sat, [c]); await onChain(t, chain, o, { version: c.versionId, what: 'another in its place' }); });

// ---------- 8.9 ----------
rule('8.9', 'a sat on a test network makes a test', async (t) => { for (const network of ['signet', 'testnet', 'regtest']) { const { chain, o, sat } = named({ network }); chain.inscribe(sat, o.entries); const r = await onChain(t, chain, o, { what: network }); t.warns(r, 'test-network'); t.is(r, 'bitcoin.network', network); } });
rule('8.9', 'a sat on the main network is no test', async (t) => { const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); t.warns(await onChain(t, chain, o), 'test-network', false); });
rule('8.9', 'a test never competes with a sat on the main network', async (t) => { const { chain, o, sats, logs, claim } = rivals({ networks: ['regtest', 'main'] }); claim(0); claim(1); for (const log of logs) t.is(await onChain(t, chain, o, { log, copies: logs }), 'bitcoin.sat', sats[1]); });

const jsonOf = (...v) => v.map((x) => JSON.stringify(x)).join(' then ');

// ---------- 8.11, 9.2 ----------
rule('8.11', 'a sat that is named and not on Bitcoin yet', async (t) => { for (const network of ['main', 'signet']) { const { chain, o, sat } = named({ network }); t.warns(await onChain(t, chain, o, { what: network }), 'not-on-bitcoin'); chain.inscribe(sat, o.entries); t.warns(await onChain(t, chain, o, { what: `${network}, on Bitcoin` }), 'not-on-bitcoin', false); } });
rule('8.11', 'a named sat that already belongs to another Original', async (t) => {
  const a = named(), b = named({ chain: a.chain, sat: a.sat }), identities = [a.author, b.author]; t.warns(await onChain(t, a.chain, b.o, { identities, what: 'before' }), 'sat-taken', false);
  a.chain.inscribe(a.sat, a.o.entries); t.warns(await onChain(t, a.chain, b.o, { identities, what: 'once it is taken' }), 'sat-taken'); t.warns(await onChain(t, a.chain, a.o, { identities, what: 'for the Original it belongs to' }), 'sat-taken', false);
});
rule('9.2', 'what goes with an Original on Bitcoin', async (t) => {
  for (const network of ['main', 'regtest']) {
    const { chain, o, sat } = named({ network }); chain.inscribe(sat, o.entries); const i = chain.inscribe(sat, [o.rename('b')]), r = await onChain(t, chain, o, { read: { tip: i.block + 9 }, what: network });
    for (const [k, v] of Object.entries({ network, sat, block: i.block + 9, index: 'made-up index', confirmations: [10, 11], holder: `holder of ${sat}` })) t.is(r, `bitcoin.${k}`, v, network);
  }
});
