// Shorthand for the cases that fetch from a test website.
import { rule } from '../lib/harness.mjs';
import { digest, evidence, logBytes, Original, utf8, Website } from '../lib/make.mjs';
import { Net } from '../lib/site.mjs';

export const SITE = 'gallery.example', FOLDER = `https://${SITE}/field-notes/`;
/** The pages of a folder that holds an Original (7.1), as bytes by host and path. */
export const folder = (o, files = [], { at = `${SITE}/field-notes/`, log = o.entries, history = o.author.kind === 'website' ? o.author.log() : null, witness = null } = {}) => ({
  [`${at}did.jsonl`]: log instanceof Uint8Array ? log : logBytes(log), ...(history ? { [`${at}author/did.jsonl`]: history } : {}), ...(witness ? { [`${at}author/did-witness.json`]: witness } : {}), ...Object.fromEntries(files.map((f) => [`${at}files/${digest(f)}`, f])),
});
/** A case with test websites of its own. */
export const online = (id, title, run, needs = ['visit']) => rule(id, title, async (t) => { const net = new Net(); try { await run(t, net); } finally { await net.close(); } }, { needs });
/** Asks a program to check the Original in a folder on the web. What else it holds is in `options`. */
export const visit = (t, net, o, { address = FOLDER, fetch = true, ...options } = {}) => t.check({ ...evidence(o, { identities: [], ...options }), log: undefined, address, fetch, network: net.network }, 'visit');
export const status = (t, r, bytes, expected, what = 'the file') => { if (!t.gives('bundle.files')) return t.lacks.add('bundle.files'); const s = r.bundle?.files?.[digest(bytes)]; return t.ok([expected].flat().includes(s), `${what} is "${s}", expected ${[expected].flat().join(' or ')}`); };
/** Nothing was fetched, so there is nothing to check yet. */
export const nothing = (t, r, what = 'the answer') => t.ok(r.result === null, `${what} has the result ${r.result}, and nothing could be fetched`);
export const text = utf8('Harbor at dawn');
export const web = (options = {}) => new Original(new Website(options.author), { file: text, ...options });
