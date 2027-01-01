// Programs that write an entry: what parts 3 to 6, 8 and 10 ask of a writer.
import { rule } from '../lib/harness.mjs';
import { judgeEntry, readLog } from '../lib/judge.mjs';
import { Bitcoin, carry, Chain, clone, edKey, freshSat, logBytes, mlKey, Original, resource, utf8, Website } from '../lib/make.mjs';
import { plain } from './_kit.mjs';
import { account, text, wallet } from './_write.mjs';

const NEW = { name: 'Harbor at dawn', file: text, mediaType: 'text/plain' }, WRITE = { needs: ['write'] };
const ask = (t, author, { log = null, change = NEW, copies = [], bitcoin = null, wallet: w = null } = {}) => t.adapter.write({ log: log && logBytes(log), author: account(author), change, copies: copies.map(logBytes), bitcoin, wallet: w });
/** Asks for an entry and compares it with the rules. `state` is what the entry should say. */
async function writes(t, author, options, state, { end = false } = {}) {
  const from = Date.now(), r = await ask(t, author, options); if (!t.ok(!r.refused, `it refused: ${r.refused}`)) return r;
  judgeEntry(t, r.log, { before: options.log ?? [], author, state, end, from, to: Date.now() }); return r;
}
const refuses = async (t, author, options, what) => { const r = await ask(t, author, options); t.ok(typeof r.refused === 'string' && r.refused && !r.log, `it wrote ${what}`); return r; };
/** What a writer may do with something it is asked for that no entry can hold: refuse, or write a good entry without it. `state` may depend on the state that it wrote. */
async function refusesOrMends(t, author, options, what, state, more) { const r = await ask(t, author, options); if (r.refused) return; t.ok(r.log, `neither an entry nor a refusal for ${what}`); judgeEntry(t, r.log, { before: options.log ?? [], author, state, from: Date.now() - 60_000, to: Date.now(), ...more }); }
const first = (more = {}) => ({ name: NEW.name, resource: resource(text), ...more }), stateOf = (o, more = {}) => { const { id, author, ...s } = clone(o.last.state); return { ...s, ...more }; };

// ---------- 3 ----------
rule('3.3', 'a first entry', async (t) => { await writes(t, new Website(), {}, first()); }, WRITE);
rule('3.3', 'a first entry by a Bitcoin identity', async (t) => { const chain = new Chain(); await writes(t, new Bitcoin(chain), { bitcoin: chain.read() }, first()); }, WRITE);
rule('3.3', 'a first entry with every optional member', async (t) => {
  const more = { metadata: { año: [1, -2, true, null, { '🌊': 'é' }], price: '1.5' }, web: 'did:webvh:QmSBDBytTt3crDikH2abC5Q3cWrMWY9TvoGr8BJGExGJPj:gallery.example' }, sat = freshSat();
  await writes(t, new Website(), { change: { ...NEW, ...more, btc: sat }, wallet: wallet([sat]), bitcoin: new Chain().read() }, first({ ...more, btc: sat }));
}, WRITE);
rule('3.3', 'names of 1 and of 1,024 characters', async (t) => { for (const name of ['a', 'a'.repeat(1024), '🌊'.repeat(512)]) await writes(t, new Website(), { change: { ...NEW, name } }, first({ name })); }, WRITE);
rule('3.3', 'names that are empty or too long', async (t) => { for (const name of ['', 'a'.repeat(1025), '🌊'.repeat(513)]) await refusesOrMends(t, new Website(), { change: { ...NEW, name } }, `a name of ${name.length} characters`, (s) => first({ name: s.name?.length >= 1 && s.name.length <= 1024 ? s.name : 'a name of 1 to 1,024 characters' })); }, WRITE);
rule('3.3', 'a media type with capitals or parameters', async (t) => { for (const mediaType of ['Text/Plain', 'text/plain; charset=utf-8']) await refusesOrMends(t, new Website(), { change: { ...NEW, mediaType } }, mediaType, first()); }, WRITE);
rule('3.3', 'the entry before has a time that is still to come', async (t) => { const o = plain({ time: new Date(Date.now() + 36e5).toISOString() }); await refuses(t, o.author, { log: o.entries, change: { name: 'b' } }, 'an entry, and its time is either not the present one or not later than the one before'); }, WRITE);
rule('3.3', 'a web address that is not a did:webvh', async (t) => { await refusesOrMends(t, new Website(), { change: { ...NEW, web: 'https://gallery.example/' } }, 'it', first()); }, WRITE);
rule('3.2', 'numbers that an entry cannot hold', async (t) => { for (const n of [1.5, 9007199254740992, -9007199254740992]) await refusesOrMends(t, new Website(), { change: { ...NEW, metadata: { n } } }, `metadata with the number ${n}`, first({ metadata: { n: String(n) } })); }, WRITE); // 3.2: written as text
rule('3.2', 'broken Unicode in a name or in the metadata', async (t) => {
  for (const c of [{ name: 'Harbor \ud800' }, { metadata: { a: '\udc00' } }, { metadata: { '\ud800': 1 } }]) { const mended = JSON.parse(JSON.stringify(c).replace(/\\ud[89a-f][0-9a-f]{2}/g, '\ufffd')); await refusesOrMends(t, new Website(), { change: { ...NEW, ...c } }, `an entry with ${JSON.stringify(c)}`, first(mended)); }
}, WRITE);
rule('3.2', 'metadata that is nested too deep', async (t) => { let deep = 1; for (let i = 0; i < 70; i++) deep = [deep]; await refuses(t, new Website(), { change: { ...NEW, metadata: { deep } } }, 'metadata with 70 levels'); }, WRITE);
rule('3.5', 'the placeholder in a name or in the metadata', async (t) => { for (const c of [{ name: 'about {SCID}' }, { metadata: { '{SCID}': 1 } }]) await refuses(t, new Website(), { change: { ...NEW, ...c } }, `an entry with ${JSON.stringify(c)}`); }, WRITE);

// ---------- 4 ----------
rule('4.5', 'an entry after the author has replaced the keys', async (t) => { const o = plain(); o.author.replace(); await writes(t, o.author, { log: o.entries, change: { name: 'b' } }, stateOf(o, { name: 'b' })); }, WRITE);
rule('4.5', 'an entry that changes nothing else, to vouch for the ones before', async (t) => { const o = plain(); o.author.replace(); await writes(t, o.author, { log: o.entries, change: {} }, stateOf(o)); }, WRITE);
rule('4.4', 'keys that the author’s identity does not list', async (t) => { const a = new Website(), b = Object.create(a, { signers: { value: [edKey(), mlKey()] }, id: { value: (k) => a.id(a.signers[k.pq ? 1 : 0]) } }); await refuses(t, b, {}, 'an entry that no reader accepts'); }, WRITE);
rule('4.4', 'an identity that has ended', async (t) => { const a = new Website(); a.end(); await refuses(t, a, {}, 'an entry that no reader accepts'); }, WRITE);
rule('4.2', 'an identity that has moved to another address', async (t) => { const o = plain(); o.author.move('new.example'); await writes(t, o.author, { log: o.entries, change: { name: 'b' } }, stateOf(o, { name: 'b' })); }, WRITE);
rule('4.2', 'an older version of the identity than an entry before names', async (t) => { const a = new Website(), old = a.fork(1); a.replace(); const o = new Original(a, { file: text }); await refuses(t, old, { log: o.entries, change: { name: 'b' } }, 'an entry that goes back to an older version'); }, WRITE);
rule('4.2', 'another author', async (t) => { const o = plain(); await refuses(t, new Website(), { log: o.entries, change: { name: 'b' } }, 'an entry by someone else'); }, WRITE);
rule('4.6', 'the author is shown which Original it is, and what changes', async (t) => {
  const made = await ask(t, new Website()); if (t.ok(!made.refused, `it refused: ${made.refused}`)) t.is(made, 'shown.original', readLog(made.log)[0].state.id, 'a first entry');
  const o = plain({ state: { metadata: { a: 1 } } });
  for (const [change, names] of [[{ name: 'b' }, ['name']], [{ file: utf8('noon'), mediaType: 'text/plain' }, ['resource']], [{ name: 'c', metadata: null }, ['metadata', 'name']], [{ end: true }, ['end']]]) {
    const r = await ask(t, o.author, { log: o.entries, change }); t.is(r, 'shown.original', o.id); if (t.gives('shown.changes')) t.equal([...(r.shown?.changes ?? [])].sort(), names, 'the changes that were shown'); else t.lacks.add('shown.changes');
  }
}, WRITE);

// ---------- 5 ----------
rule('5.1', 'each change, with the rest of the state as it was', async (t) => {
  const sat = freshSat(), o = plain({ state: { metadata: { a: 1 }, btc: sat } });
  for (const [change, more] of [[{ name: 'b' }, { name: 'b' }], [{ file: utf8('noon'), mediaType: 'text/plain' }, { resource: resource(utf8('noon')) }], [{ file: utf8('# noon'), mediaType: 'text/markdown' }, { resource: resource(utf8('# noon'), 'text/markdown') }], [{ metadata: { b: 2 } }, { metadata: { b: 2 } }]]) await writes(t, o.author, { log: o.entries, change }, stateOf(o, more));
  const { metadata, ...without } = stateOf(o); await writes(t, o.author, { log: o.entries, change: { metadata: null } }, without);
}, WRITE);
rule('5.1', 'a web address that is added, changed or removed', async (t) => {
  const [one, two] = ['gallery.example', 'museum.example:harbor'].map((d) => `did:webvh:QmSBDBytTt3crDikH2abC5Q3cWrMWY9TvoGr8BJGExGJPj:${d}`), bare = plain(), o = plain({ state: { web: one } }), { web, ...without } = stateOf(o);
  await writes(t, bare.author, { log: bare.entries, change: { web: one } }, stateOf(bare, { web: one })); await writes(t, o.author, { log: o.entries, change: { web: two } }, stateOf(o, { web: two })); await writes(t, o.author, { log: o.entries, change: { web: null } }, without);
}, WRITE);
rule('5.1', 'a sat that was named stays', async (t) => {
  const [sat, other] = [freshSat(), freshSat()], o = plain({ state: { btc: sat } }), chain = new Chain();
  for (const btc of [other, null]) await refusesOrMends(t, o.author, { log: o.entries, change: { btc }, wallet: wallet([sat], [other]), bitcoin: chain.read() }, 'another sat', stateOf(o));
}, WRITE);
rule('5.2', 'an entry that ends the Original', async (t) => { const o = plain({ state: { metadata: { a: 1 } } }); o.author.replace(); await writes(t, o.author, { log: o.entries, change: { end: true } }, stateOf(o), { end: true }); }, WRITE);
rule('5.2', 'an end that also changes something', async (t) => { const o = plain(); await refusesOrMends(t, o.author, { log: o.entries, change: { end: true, name: 'b' } }, 'an end with a new name', stateOf(o), { end: true }); }, WRITE);
rule('5.2', 'an entry after the end', async (t) => { const o = plain(); o.end(); for (const change of [{ name: 'b' }, { end: true }]) await refuses(t, o.author, { log: o.entries, change }, 'an entry after the end'); }, WRITE);

// ---------- 6 ----------
rule('6.1', 'a file that still has a log block on it', async (t) => {
  const o = plain({ file: text }), file = carry(text, o.entries); await refusesOrMends(t, new Website(), { change: { ...NEW, file } }, 'an entry for a file with a log block', first());
  await refusesOrMends(t, o.author, { log: o.entries, change: { file, mediaType: 'text/plain', name: 'b' } }, 'an entry for a file with a log block', stateOf(o, { name: 'b' }));
}, WRITE);

// ---------- 8.1 ----------
const sats = async (t, btc, { chain = new Chain(), author = new Website(), log = null, held = wallet([btc]), read, copies, bitcoin = chain.read(read), change = log ? { btc } : { ...NEW, btc } } = {}) => ({ author, options: { log, change, wallet: held, bitcoin, copies } });
rule('8.1', 'a sat that is named in a later entry', async (t) => { const o = plain(), sat = freshSat(), { options } = await sats(t, sat, { log: o.entries }); await writes(t, o.author, options, stateOf(o, { btc: sat })); }, WRITE);
rule('8.1', 'a sat that holds something else', async (t) => { const sat = freshSat(), chain = new Chain(); chain.put(sat, { contentType: 'text/plain', body: utf8('hello') }); const { author, options } = await sats(t, sat, { chain }); await writes(t, author, options, first({ btc: sat })); }, WRITE);
for (const [what, make] of [
  ['the author’s wallet does not hold', (sat) => ({ held: wallet([freshSat()]) })],
  ['already has an Originals inscription', (sat) => { const chain = new Chain(), o = plain({ state: { btc: sat } }); chain.inscribe(sat, o.entries); return { chain }; }],
  ['could not be read', (sat) => ({ read: { unread: [sat] } })],
  ['another Original has named', (sat) => ({ copies: [plain({ state: { btc: sat } }).entries] })],
]) rule('8.1', `a sat that ${what}`, async (t) => { const sat = freshSat(), { author, options } = await sats(t, sat, make(sat)); await refuses(t, author, options, 'an entry that names it'); }, WRITE);
rule('8.1', 'another branch of this Original has named another sat', async (t) => { const o = plain(), [a, b] = [freshSat(), freshSat()], branch = [...o.entries, o.sat(a, { push: false })], { options } = await sats(t, b, { log: o.entries, copies: [branch], held: wallet([a], [b]) }); await refuses(t, o.author, options, 'an entry that names a second sat'); }, WRITE);
rule('8.1', 'the sat of the author’s own identity', async (t) => { const chain = new Chain(), author = new Bitcoin(chain), { options } = await sats(t, author.did, { chain, author }); await refuses(t, author, options, 'an entry that names it'); }, WRITE);
rule('8.1', 'a sat on another network than the author’s Bitcoin identity', async (t) => { const chain = new Chain(), author = new Bitcoin(chain, { network: 'signet' }), { options } = await sats(t, freshSat(), { chain, author }); await refuses(t, author, options, 'an entry that names it'); }, WRITE);
rule('8.1', 'a sat on the same network as the author’s Bitcoin identity', async (t) => { for (const network of ['main', 'signet']) { const chain = new Chain(), author = new Bitcoin(chain, { network }), sat = freshSat(network), { options } = await sats(t, sat, { chain, author }); await writes(t, author, options, first({ btc: sat })); } }, WRITE);
rule('12.3', 'a sat that does not exist, or is written in another way', async (t) => { for (const btc of ['did:btco:2099999997690000', 'did:btco:01', 'did:btco:1,000', '1000', 'did:btco:main:1000']) { const { author, options } = await sats(t, btc); await refuses(t, author, options, `an entry that names ${btc}`); } }, WRITE);

// ---------- 10 ----------
rule('10', 'an entry that would be over its limit', async (t) => { await refuses(t, new Website(), { change: { ...NEW, metadata: { note: 'x'.repeat(65_536) } } }, 'an entry of more than 65,536 bytes'); }, WRITE);
rule('10', 'the author is warned before the log is too long for one inscription', async (t) => {
  const o = plain(); while (logBytes(o.entries).length < 335_000) o.rename(`name ${o.entries.length}`);
  const r = await writes(t, o.author, { log: o.entries, change: { name: 'b' } }, stateOf(o, { name: 'b' })); t.tells(r, 'name-a-sat-soon'); // about 340,000 bytes, with room for two more entries
}, WRITE);
