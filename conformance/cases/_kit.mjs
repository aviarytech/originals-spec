// Shorthand the case files share.
import { rule } from '../lib/harness.mjs';
import { Bitcoin, Chain, evidence, freshSat, jcs, logBytes, Original, Website } from '../lib/make.mjs';

/** An Original by a website identity, with one entry, and a second when `edit` is given. */
export const plain = (options) => new Original(new Website(), options);
export const line = (e) => jcs(e);
/** Judges one log and expects one result. */
export async function expect(t, o, result, options, what) {
  const r = await t.check(evidence(o, options));
  t.is(r, 'result', result, what);
  return r;
}
/** Broken logs, one per case: each differs from a good one in one thing only. */
export const refused = (id, table) => { for (const [title, make] of table) rule(id, title, async (t) => { const o = await make(); await expect(t, o.log ? o.o : o, 'invalid', o.log ? { log: o.log } : {}); }); };
export const accepted = (id, table) => { for (const [title, make] of table) rule(id, title, async (t) => { const o = await make(); await expect(t, o.log ? o.o : o, 'verified', o.log ? { log: o.log } : {}); }); };
/** The log with the text of one line edited by hand. The signatures stay those of the entry as a careless reader would read it. */
export function edited(o, from, to, n = o.entries.length - 1) {
  const lines = o.entries.map(line), was = lines[n];
  lines[n] = was.replace(from, () => to);
  if (lines[n] === was) throw new Error(`nothing to edit: ${from}`);
  return { o, log: logBytes(lines) };
}

/** An Original that names a sat in its first entry, by a website or a Bitcoin identity, on a chain of its own. */
export function named({ bitcoin = false, network = 'main', chain = new Chain(), author = bitcoin ? new Bitcoin(chain, { network }) : new Website(), sat = freshSat(network), ...options } = {}) {
  const o = new Original(author, { ...options, state: { btc: sat, ...options.state } });
  return { chain, author, sat, o };
}
/** Judges an Original by a chain. `log` is the copy handed over; `sale` the sat for sale. */
export async function onChain(t, chain, o, { read, what, result = 'verified', version, ...options } = {}) {
  const r = await t.check(evidence(o, { bitcoin: chain.read(read), ...options }));
  t.is(r, 'result', result, what);
  if (version) t.is(r, 'version', version, what);
  return r;
}
