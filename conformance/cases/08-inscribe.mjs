// Programs that put a log on Bitcoin: what 8.2, 8.3, 8.10, 12.1 and 12.2 ask of them.
import { rule } from '../lib/harness.mjs';
import { judgeInscriptions } from '../lib/judge.mjs';
import { carry, Chain, freshSat, logBytes, utf8 } from '../lib/make.mjs';
import { named, plain } from './_kit.mjs';
import { text, wallet } from './_write.mjs';

const INSCRIBE = { needs: ['inscribe'] };
const ask = (t, o, { file = null, chain = new Chain(), held = [[o.last.state.btc]], log = o.entries } = {}) => t.adapter.inscribe({ log: logBytes(log), identities: o.author.kind === 'website' ? [o.author.log()] : [], file, bitcoin: chain.read(), wallet: wallet(...held) });
/** Asks for the inscriptions, and compares them with the rules. `entries` are the ones that have not counted yet. */
async function inscribes(t, o, { entries = o.entries, body = null, ...options } = {}) { const r = await ask(t, o, { file: body, ...options }); if (t.ok(r.inscriptions?.length, `it made none: ${r.refused}`)) judgeInscriptions(t, r.inscriptions, { sat: o.last.state.btc, entries, file: body }); return r; }
const refuses = async (t, o, options, what) => { const r = await ask(t, o, options); t.ok(typeof r.refused === 'string' && r.refused && !r.inscriptions?.length, `it made ${what}`); };
const long = (o, bytes) => { for (let n = 0; logBytes(o.entries).length < bytes; n++) o.rename(`name ${n}`); return o; };

rule('12.1', 'a log on the sat it names', async (t) => { const { o } = named({ state: { metadata: { año: [1, -2, 23, 24, 255, 256, 65_535, 65_536, 4_294_967_295, 4_294_967_296, -4_294_967_297, 9_007_199_254_740_991, true, false, null, {}, '🌊'], b: 'x'.repeat(300) } } }); o.rename('b'); await inscribes(t, o); }, INSCRIBE);
rule('12.1', 'a log with the file beside it', async (t) => { const { o } = named({ file: text, mediaType: 'text/markdown' }); await inscribes(t, o, { body: text }); }, INSCRIBE);
rule('12.1', 'a log on a sat of a test network', async (t) => { const { o } = named({ network: 'signet' }); await inscribes(t, o); }, INSCRIBE);
rule('12.1', 'a file that the last entry does not name', async (t) => { const { o } = named({ file: text }); o.file(utf8('noon')); const r = await ask(t, o, { file: text }); if (!r.refused) judgeInscriptions(t, r.inscriptions, { sat: o.last.state.btc, entries: o.entries }); }, INSCRIBE);
rule('6.1', 'a file that still has a log block on it, beside its log', async (t) => { const { o } = named({ file: text }), r = await ask(t, o, { file: carry(text, o.entries) }); if (!r.refused) judgeInscriptions(t, r.inscriptions, { sat: o.last.state.btc, entries: o.entries }); }, INSCRIBE);
rule('10', 'a file that does not fit beside the log', async (t) => { const file = utf8('x'.repeat(347_000)), { o } = named({ file }), r = await ask(t, o, { file }); if (!r.refused) judgeInscriptions(t, r.inscriptions, { sat: o.last.state.btc, entries: o.entries }); }, INSCRIBE);
rule('10', 'a log too long for one inscription', async (t) => { const { o } = named(); await inscribes(t, long(o, 400_000)); }, INSCRIBE);
rule('10', 'a sat that was named too late', async (t) => { const o = long(plain(), 360_000); o.sat(freshSat()); await refuses(t, o, {}, 'inscriptions, and none of them can count'); }, INSCRIBE);
rule('8.2', 'a log that names no sat', async (t) => { await refuses(t, plain(), { held: [[freshSat()]] }, 'an inscription for a log that names no sat'); }, INSCRIBE);
rule('8.2', 'a sat that the wallet does not hold', async (t) => { const { o } = named(); await refuses(t, o, { held: [[freshSat()]] }, 'an inscription on a sat that the wallet does not hold'); }, INSCRIBE);
rule('8.3', 'only the entries that have not counted yet', async (t) => { const { o, chain, sat } = named(); o.rename('b'); chain.inscribe(sat, o.entries); const from = o.entries.length; o.rename('c'); o.rename('d'); await inscribes(t, o, { chain, entries: o.entries.slice(from) }); }, INSCRIBE);
rule('8.3', 'nothing new to inscribe', async (t) => { const { o, chain, sat } = named(); chain.inscribe(sat, o.entries); const r = await ask(t, o, { chain }); t.ok(r.refused || r.inscriptions?.length === 0, 'it made an inscription that does not count'); }, INSCRIBE);
rule('8.3', 'a log that does not carry on from what counted', async (t) => { const { o, chain, sat } = named(), other = o.rename('c', { push: false }); chain.inscribe(sat, [...o.entries, other]); o.rename('b'); await refuses(t, o, { chain }, 'an inscription that does not count'); }, INSCRIBE);
rule('8.3', 'a sat that belongs to another Original', async (t) => { const chain = new Chain(), sat = freshSat(), a = named({ chain, sat }), { o } = named({ chain, sat }); chain.inscribe(sat, a.o.entries); await refuses(t, o, { chain }, 'an inscription that can never count'); }, INSCRIBE);

rule('8.10', 'what the author is told before inscribing', async (t) => { const { o } = named(), r = await ask(t, o); for (const k of ['cost', 'public-for-good']) t.tells(r, k); t.tells(r, 'same-output', false); }, INSCRIBE);
rule('8.10', 'whether the same wallet output also holds the sat of the author’s identity', async (t) => {
  const { o, sat, author, chain } = named({ bitcoin: true }); t.tells(await ask(t, o, { chain, held: [[author.did, sat]] }), 'same-output'); t.tells(await ask(t, o, { chain, held: [[author.did], [sat, freshSat()]] }), 'same-output', false);
}, INSCRIBE);
