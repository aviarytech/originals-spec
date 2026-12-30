// Part 5: changing, ending, branches and copies of one entry.
import { rule } from '../lib/harness.mjs';
import { Chain, clone, edKey, spoil } from '../lib/make.mjs';
import { accepted, expect, plain, refused } from './_kit.mjs';

const WEB = 'did:webvh:QmfT4uqcLMDWouRURrrZRH8Hs6nb48L4ffvqxuGKAnHrhv:site.example', SAT = 'did:btco:1234567890';
const then = (first, change, options) => { const o = plain({ state: first }); o.add(change, options); return o; };
/** A copy of a log with one signature of entry `n` changed. */
const damaged = (entries, n) => { const c = clone(entries); c[n - 1].proof[0] = spoil(c[n - 1].proof[0]); return c; };

// ---------- 5.1 ----------
accepted('5.1', [
  ['every member that may change, changed', () => then({ metadata: { a: 1 }, web: WEB }, (s) => { s.name = 'New'; s.metadata = { b: 2 }; s.web = WEB.replace('site', 'other'); s.resource.size = 1; })],
  ['the optional members left out later', () => then({ metadata: { a: 1 }, web: WEB }, (s) => { delete s.metadata; delete s.web; })],
  ['the optional members added later', () => then({}, (s) => { s.metadata = { a: 1 }; s.web = WEB; })],
  ['an entry that changes nothing', () => then({}, () => {})],
]);
rule('5.1', 'a sat that a later entry leaves out', async (t) => {
  const o = then({ btc: SAT }, (s) => { delete s.btc; }); await expect(t, o, 'invalid', { bitcoin: new Chain().read() });
});

// ---------- 5.2 ----------
rule('5.2', 'an Original that was ended', async (t) => { const o = plain(); o.end(); const r = await expect(t, o, 'verified'); t.is(r, 'version', o.last.versionId); });
rule('5.2', 'an Original that was not', async (t) => { const o = plain(); o.rename('b'); const r = await expect(t, o, 'verified'); t.warns(r, 'ended', false); });
accepted('5.2', [['an end that names a newer identity version', () => { const o = plain(); o.author.list({ ...o.author.keys, 'key-9': edKey() }); o.end(); return o; }]]);
const ending = (first, change) => () => then(first, change, { end: true });
refused('5.2', [
  ['an end that changes the name', ending({}, (s) => { s.name = 'New'; })],
  ['an end that changes the file', ending({}, (s) => { s.resource.size += 1; })],
  ['an end that adds metadata', ending({}, (s) => { s.metadata = {}; })],
  ['an end that drops metadata', ending({ metadata: { a: 1 } }, (s) => { delete s.metadata; })],
  ['an end that adds a web address', ending({}, (s) => { s.web = WEB; })],
  ['an end that changes the web address', ending({ web: WEB }, (s) => { s.web = WEB.replace('site', 'other'); })],
  ['an end that drops the web address', ending({ web: WEB }, (s) => { delete s.web; })],
  ['an entry after the end', () => { const o = plain(); o.end(); o.rename('b'); return o; }],
  ['a second end after the end', () => { const o = plain(); o.end(); o.end(); return o; }],
]);
rule('5.2', 'an ended Original whose author later replaced the keys', async (t) => { const o = plain(); o.end(); o.author.replace(); await expect(t, o, 'incomplete'); });

rule('5.2', 'an end that adds a sat', async (t) => { await expect(t, then({}, (s) => { s.btc = SAT; }, { end: true }), 'invalid', { bitcoin: new Chain().read() }); });

// ---------- 5.3 ----------
rule('5.3', 'two branches, whichever copy is asked about', async (t) => {
  const o = plain(), b = o.rename('b', { push: false }), c = o.rename('c', { push: false }), one = [o.last, b], two = [o.last, c];
  for (const [log, copies] of [[one, [two]], [two, [one]], [[o.last], [one, two]]]) t.warns(await expect(t, o, 'incomplete', { log, copies }), 'branches');
});
rule('5.3', 'a branch is not chosen for being longer, or for its date', async (t) => {
  const o = plain(), b = o.rename('b', { push: false }), c = o.rename('c', { push: false }), d = o.rename('d', { parent: c, push: false });
  t.warns(await expect(t, o, 'incomplete', { log: [o.last, c, d], copies: [[o.last, b]] }), 'branches');
});
rule('5.3', 'two branches that parted long before their last entries', async (t) => {
  const o = plain(), grow = (n) => { const log = [o.entries[0]]; for (const name of ['x', 'y', 'z']) log.push(o.rename(name + n, { parent: log.at(-1), push: false })); return log; };
  t.warns(await expect(t, o, 'incomplete', { log: grow(1), copies: [grow(2)] }), 'branches');
});
rule('5.3', 'a branch with a bad signature does not count, but there is a warning', async (t) => {
  const o = plain(), b = [o.last, o.rename('b', { push: false })], c = [o.last, o.rename('c', { push: false })];
  const r = await expect(t, o, 'verified', { log: b, copies: [damaged(c, 2)] }); t.is(r, 'version', b[1].versionId); t.warns(r, 'copy-not-used'); t.warns(r, 'branches', false);
  const s = await expect(t, o, 'verified', { log: damaged(c, 2), copies: [b] }, 'asked about the bad branch'); t.is(s, 'version', b[1].versionId); t.warns(s, 'copy-not-used');
});
rule('5.3', 'a branch whose key is no longer in use does not count', async (t) => {
  const o = plain(), old = [o.last, o.rename('b', { push: false })]; o.author.replace();
  const now = [o.last, o.rename('c', { push: false })], r = await expect(t, o, 'verified', { log: now, copies: [old] }); t.is(r, 'version', now[1].versionId); t.warns(r, 'copy-not-used');
});

// ---------- 5.4 ----------
rule('5.4', 'two copies whose proofs are in another order are one log', async (t) => {
  const o = plain(); o.rename('b'); const other = clone(o.entries); for (const e of other) e.proof.reverse();
  const r = await expect(t, o, 'verified', { copies: [other] }); t.warns(r, 'branches', false);
});
rule('5.4', 'a bad proof in one copy does not spoil the other', async (t) => {
  const o = plain(); o.rename('b');
  for (const n of [1, 2]) { await expect(t, o, 'verified', { copies: [damaged(o.entries, n)] }, `the other copy is bad at entry ${n}`); await expect(t, o, 'verified', { log: damaged(o.entries, n), copies: [o.entries] }, `the copy asked about is bad at entry ${n}`); }
});
rule('5.4', 'a good proof does not mend another copy', async (t) => { const o = plain(); o.rename('b'); await expect(t, o, 'invalid', { log: damaged(o.entries, 1), copies: [damaged(o.entries, 2)] }); });
