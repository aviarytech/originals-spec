// Part 10: the limits of a log, an entry, an inscription and an identity.
import { rule } from '../lib/harness.mjs';
import { cbor, Chain, clone, edKey, freshSat, jcs, logBytes, Original, utf8, Website } from '../lib/make.mjs';
import { expect, named, onChain, plain } from './_kit.mjs';

const ENTRY = 65_536, INSCRIPTION = 350_000, LOG = 16 * 1024 * 1024;
const size = (e) => utf8(jcs(e)).length;
/** Adds an entry whose JCS form, signatures and all, is exactly `bytes` long. */
function filled(o, bytes, change = () => {}, options = {}) {
  for (let n = bytes - 5_000; ;) {
    const e = o.add((s) => { s.metadata = { note: 'x'.repeat(n) }; change(s); }, { ...options, push: false }), short = bytes - size(e);
    if (short === 0) { o.entries.push(e); return e; }
    n += short; // a base58 signature can be a letter shorter or longer, so this may take a few turns
  }
}
rule('10', 'an entry of exactly 65,536 bytes', async (t) => { const o = plain(); filled(o, ENTRY); await expect(t, o, 'verified'); });
rule('10', 'an entry of 65,537 bytes', async (t) => { const o = plain(); filled(o, ENTRY + 1); await expect(t, o, 'invalid'); });
rule('10', 'an entry that is too long only as it is written, and not in JCS form', async (t) => { const o = plain(); filled(o, ENTRY - 10); await expect(t, o, 'verified', { log: utf8(`${jcs(o.entries[0])}\n${jcs(o.last).replace('{', '{' + ' '.repeat(500))}\n`) }); });
rule('10', 'an entry that is under the limit in letters and over it in bytes', async (t) => { const o = plain({ state: { metadata: { note: 'é'.repeat(31_000) } } }); t.ok(jcs(o.last).length < ENTRY && size(o.last) > ENTRY, 'the suite made such an entry'); await expect(t, o, 'invalid'); });

/** A log of `n` entries of the full size. Two of them are 128 KiB, so 128 pairs make 16 MiB. */
function long(o, n, change, options) { while (o.entries.length < n) filled(o, ENTRY, change, options); return o; }
/** How long one more entry must be to bring the log to exactly 16 MiB, line feeds included. One that is `past(o)` longer is over 16 MiB without them too. */
const room = (o) => LOG - logBytes(o.entries).length - 1, past = (o) => o.entries.length + 2;
rule('10', 'a log of exactly 16 MiB, and one that is over it', async (t) => {
  const o = long(plain(), 256), n = room(o), more = past(o); filled(o, n); t.equal(logBytes(o.entries).length, LOG, 'the suite made 16 MiB'); await expect(t, o, 'verified', {}, '16 MiB'); o.entries.pop(); filled(o, n + more); await expect(t, o, 'invalid', {}, 'over 16 MiB');
});

const inscriptionSize = (entries, body) => cbor({ entries: clone(entries) }).length + (body?.length ?? 0);
for (const [over, words] of [[0, 'exactly 350,000 bytes'], [1, '350,001 bytes']]) {
  rule('10', `an inscription of ${words}, with its file`, async (t) => {
    const file = (n) => new Uint8Array(n).fill(120), sat = freshSat(), author = new Website(), make = (n) => new Original(author, { file: file(n), state: { btc: sat } });
    let n = 300_000, o = make(n); while (inscriptionSize(o.entries, file(n)) !== INSCRIPTION + over) { n += INSCRIPTION + over - inscriptionSize(o.entries, file(n)); o = make(n); }
    const chain = new Chain(); chain.inscribe(sat, o.entries, { body: file(n) }); t.is(await onChain(t, chain, o), 'bitcoin.sat', over ? null : sat);
  });
  rule('10', `an inscription of ${words}, entries only`, async (t) => {
    const { chain, o, sat } = named(); long(o, 6); const rest = () => INSCRIPTION + over - inscriptionSize(o.entries);
    let e = filled(o, 12_000); for (let d; (d = rest()) !== 0;) { o.entries.pop(); e = filled(o, size(e) + d); }
    chain.inscribe(sat, o.entries); t.is(await onChain(t, chain, o), 'bitcoin.sat', over ? null : sat);
  });
}
rule('10', 'an inscription that would take the log over 16 MiB', async (t) => {
  const { chain, o, sat } = named(); long(o, 256); for (let i = 0; i < 256; i += 5) chain.inscribe(sat, o.entries.slice(i, i + 5));
  const at = o.last.versionId, n = room(o), over = filled(o, n + past(o)); o.entries.pop(); const fits = filled(o, n);
  chain.inscribe(sat, [over]); await onChain(t, chain, o, { log: [o.entries[0]], version: at }); chain.inscribe(sat, [fits]); await onChain(t, chain, o, { log: [o.entries[0]], version: fits.versionId, what: 'one that brings it to exactly 16 MiB' });
});
rule('10', 'an inscription that holds an entry of 65,537 bytes', async (t) => {
  const { chain, o, sat } = named(); chain.inscribe(sat, o.entries); const first = o.last, big = filled(o, ENTRY + 1); o.entries.pop(); const fits = filled(o, ENTRY);
  chain.inscribe(sat, [big]); await onChain(t, chain, o, { log: [first], version: first.versionId }); chain.inscribe(sat, [fits]); await onChain(t, chain, o, { log: [first], version: fits.versionId, what: 'one of 65,536 bytes after it' });
});

const versions = (n) => { const a = new Website(); while (a.entries.length < n) a.list(a.entries.length % 2 ? { ...a.keys, 'key-x': edKey('extra') } : { 'key-1': a.keys['key-1'], 'pq-1': a.keys['pq-1'] }); return a; };
rule('10', 'an entry that names the 1,000th version of the author’s identity', async (t) => { await expect(t, new Original(versions(1000)), 'verified'); });
rule('10', 'an entry that names the first version of an identity that has 1,001', async (t) => {
  const a = versions(1001); await expect(t, new Original(a, { body: (e) => { e.state.author.versionId = a.at(1); } }), 'verified');
});
rule('10', 'an entry that names the 1,001st version', async (t) => { await expect(t, new Original(versions(1001)), 'incomplete'); });
