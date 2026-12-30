// Part 9: the steps of a check, its report, and the buyer's check.
import { rule } from '../lib/harness.mjs';
import { Bitcoin, Chain, clone, evidence, freshSat, jcs, METHOD, Original, spoil, utf8 } from '../lib/make.mjs';
import { expect, named, onChain, plain } from './_kit.mjs';

const damaged = (entries, n = entries.length) => { const c = clone(entries); c[n - 1].proof[0] = spoil(c[n - 1].proof[0]); return c; };
const method = (m) => plain({ body: (e) => { if (m === undefined) delete e.parameters.method; else e.parameters.method = m; } });

// ---------- the steps ----------
rule('9.1', 'step 1: a method this reader does not know', async (t) => { for (const m of ['og:1.0-draft.40', 'og:99.0', 'OG:1.0-DRAFT.4', `${METHOD} `]) await expect(t, method(m), 'unsupported', {}, `method ${JSON.stringify(m)}`); });
rule('9.1', 'step 1: with an unknown method, nothing else is judged', async (t) => {
  const o = method('og:9.0'), e = clone(o.last); e.state = 'something new'; e.proof = []; await expect(t, o, 'unsupported', { log: [e] }); await expect(t, o, 'unsupported', { log: utf8(`${jcs(o.last)}\nnot JSON\n`) }, 'a later line is not JSON');
});
rule('9.1', 'step 1: no method, or one that is not text', async (t) => { for (const m of [undefined, 4, null, [METHOD]]) await expect(t, method(m), 'invalid', {}, `method ${JSON.stringify(m)}`); });
rule('9.1', 'step 1: no id in the first entry', async (t) => { await expect(t, plain({ body: (e) => { delete e.state.id; } }), 'invalid'); await expect(t, plain({ body: (e) => { e.state.id = 7; } }), 'invalid', {}, 'a number'); });
rule('9.1', 'step 2: a fault in the copy is only a warning once the log has counted', async (t) => {
  const { chain, o, sat } = named(); o.rename('b'); chain.inscribe(sat, o.entries);
  for (const n of [1, 2]) { const r = await onChain(t, chain, o, { log: damaged(o.entries, n), version: o.last.versionId, what: `a bad signature in entry ${n}` }); t.warns(r, 'copy-fault'); }
  const c = clone(o.entries); c[1].state.name = 'forged'; await onChain(t, chain, o, { log: c, version: o.last.versionId, what: 'a changed name' });
});
rule('9.1', 'step 2: a sat that only another copy names', async (t) => { const o = plain(), chain = new Chain(), first = [...o.entries], sat = freshSat(); o.sat(sat); chain.inscribe(sat, o.entries); t.is(await onChain(t, chain, o, { log: first, copies: [o.entries], version: o.last.versionId }), 'bitcoin.sat', sat); });
rule('9.1', 'step 3: the named sat could not be read', async (t) => {
  const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); t.warns(await onChain(t, chain, o, { result: 'incomplete', read: { unread: [sat] } }), 'sat-unread');
  await expect(t, o, 'incomplete', {}, 'nothing was read from Bitcoin at all');
});
rule('9.1', 'step 3: another copy, verified otherwise, names a sat that could not be read', async (t) => { const o = plain(), chain = new Chain(), first = [...o.entries], sat = freshSat(); o.sat(sat); await onChain(t, chain, o, { log: first, copies: [o.entries], result: 'incomplete', read: { unread: [sat] } }); });
rule('9.1', 'step 3: a faulty copy that names a sat that could not be read', async (t) => {
  const { chain, o, sat } = named(); const r = await onChain(t, chain, o, { log: damaged(o.entries), result: 'incomplete', read: { unread: [sat] } }); t.warns(r, 'copy-fault'); t.warns(r, 'sat-unread');
  await onChain(t, chain, o, { log: damaged(o.entries), result: 'invalid', what: 'the same copy once the sat was read' });
});
rule('9.1', 'step 3: only a faulty other copy names a sat that could not be read', async (t) => { const o = plain(), chain = new Chain(), first = [...o.entries], sat = freshSat(); o.sat(sat); await onChain(t, chain, o, { log: first, copies: [damaged(o.entries)], version: first[0].versionId, read: { unread: [sat] } }); });
rule('9.1', 'step 3: a sat that the log does not name could not be read', async (t) => { const o = plain(); await onChain(t, new Chain(), o, { read: { unread: [freshSat()] } }); });

// ---------- 9.1, 9.3 ----------
rule('9.1', 'a reason comes with every result', async (t) => {
  const o = plain(); for (const [result, options] of [['verified', {}], ['incomplete', { identities: [] }], ['invalid', { log: damaged(o.entries) }]]) { const r = await expect(t, o, result, options); if (t.gives('reason')) t.ok(typeof r.reason === 'string' && r.reason !== '', `no reason for ${result}`); else t.lacks.add('reason'); }
});
rule('9.3', 'which version of the author’s identity was used', async (t) => { const o = plain(); o.author.move('new.example'); const r = await expect(t, o, 'verified'); t.is(r, 'identity.version', o.author.versionId); });

// ---------- 9.4 ----------
const sold = async (t, x, want, { read, sale = x.sat, result = 'verified', what, ...options } = {}) => { const r = await onChain(t, x.chain, x.o, { sale, read, result, what, ...options }); t.is(r, 'buyer', want, what); return r; };
const anchored = (options) => { const x = named(options); x.first = x.chain.inscribe(x.sat, x.o.entries); return x; };
const later = () => { const o = plain(), chain = new Chain(), sat = freshSat(); o.sat(sat); return { o, chain, sat, author: o.author, first: chain.inscribe(sat, o.entries) }; };
rule('9.4', 'six confirmations pass and five do not', async (t) => { const x = anchored(); await sold(t, x, true, { read: { tip: x.first.block + 5 }, what: 'six' }); await sold(t, x, false, { read: { tip: x.first.block + 4 }, what: 'five' }); });
rule('9.4', 'every inscription that counted needs six confirmations', async (t) => { const x = anchored(), i = x.chain.inscribe(x.sat, [x.o.rename('b')], { block: x.first.block + 20 }); await sold(t, x, false, { read: { tip: i.block + 4 }, what: 'five for the last one' }); await sold(t, x, true, { read: { tip: i.block + 5 }, what: 'six for the last one' }); });
rule('9.4', 'an inscription that does not count needs none', async (t) => { const x = anchored(), i = x.chain.inscribe(x.sat, damaged([x.o.rename('b', { push: false })]), { block: x.first.block + 20 }); await sold(t, x, true, { read: { tip: i.block } }); });
rule('9.4', 'another sat is for sale', async (t) => sold(t, anchored(), false, { sale: freshSat() }));
rule('9.4', 'not on Bitcoin yet', async (t) => sold(t, named(), false));
rule('9.4', 'the named sat was taken by another Original', async (t) => { const a = anchored(), b = named({ chain: a.chain, sat: a.sat }); a.chain.inscribe(a.sat, b.o.entries); await sold(t, b, false, { identities: [a.author, b.author] }); });
rule('9.4', 'a result that is incomplete', async (t) => { const x = anchored(), early = x.author.log(); x.author.replace(); x.chain.inscribe(x.sat, [x.o.rename('b')]); await sold(t, x, false, { result: 'incomplete', identities: [early] }); });
rule('9.4', 'the sat was named later: a search is needed', async (t) => { const x = later(); await sold(t, x, false, { read: { searched: false }, what: 'no search' }); await sold(t, x, true, { what: 'a search' }); });
rule('9.4', 'the sat was named later: a sat that the search could not read', async (t) => sold(t, later(), false, { read: { unread: [freshSat()] } }));
rule('9.4', 'the sat was named in the first entry: no search is needed', async (t) => sold(t, anchored(), true, { read: { searched: false, unread: [freshSat()] } }));
rule('9.4', 'a branch that lost to an earlier claim', async (t) => {
  const o = plain(), chain = new Chain(), sats = [freshSat(), freshSat()], logs = sats.map((s) => [o.last, o.sat(s, { push: false })]); chain.inscribe(sats[0], logs[0]); chain.inscribe(sats[1], logs[1]);
  await sold(t, { o, chain }, false, { log: logs[1], sale: sats[1], what: 'the sat that lost' }); await sold(t, { o, chain }, true, { log: logs[1], sale: sats[0], what: 'the sat that won' });
});
rule('9.4', 'a newer identity version removed the key: the warning is there', async (t) => { const x = anchored(); x.author.replace(); t.warns(await sold(t, x, true), 'key-removed'); });
rule('9.4', 'an Original that was ended: the warning is there', async (t) => { const x = named(); x.o.end(); x.chain.inscribe(x.sat, x.o.entries); t.warns(await sold(t, x, true), 'ended'); });
rule('9.4', 'a Bitcoin identity', async (t) => sold(t, anchored({ bitcoin: true }), true));

// ---------- 9.5 ----------
rule('9.5', 'evidence that has nothing to do with the Original changes nothing', async (t) => {
  const { chain, o, sat } = named(), other = named({ chain }); chain.inscribe(sat, o.entries); chain.inscribe(other.sat, other.o.entries); const b = new Bitcoin(chain); b.replace();
  const keep = await t.one(evidence(o, { bitcoin: chain.read() })), r = await t.one(evidence(o, { copies: [other.o.entries], identities: [other.author, o.author], bitcoin: chain.read() }));
  for (const k of ['result', 'version', 'bitcoin.sat']) t.is(r, k, k === 'version' ? keep.version : k === 'result' ? 'verified' : sat);
});
rule('9.5', 'missing evidence is never verified or invalid', async (t) => {
  const { chain, o, sat, author } = named({ bitcoin: true }), w = named({ chain }); chain.inscribe(sat, o.entries); chain.inscribe(w.sat, w.o.entries);
  for (const [what, x, options] of [['no history of the website identity', w.o, { bitcoin: chain.read(), identities: [] }], ['nothing from Bitcoin', o, { bitcoin: null }], ['the Original’s sat', o, { bitcoin: chain.read({ unread: [sat] }) }], ['the identity’s sat', o, { bitcoin: chain.read({ unread: [author.did] }) }]]) await expect(t, x, 'incomplete', options, what);
});
rule('9.5', 'a Bitcoin identity, and nothing from Bitcoin', async (t) => { await expect(t, new Original(new Bitcoin(new Chain())), 'incomplete'); });
