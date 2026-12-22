// Shorthand for cases about carried files.
import { World, webvh, OBTAINED, utf8, digest } from './_kit.mjs';
import { sample } from '../lib/carriers.mjs';

/** An Original whose last entry is a version of `mediaType` with these bytes. */
export function piece(mediaType, bytes = sample(mediaType), { author = webvh(), name } = {}) {
  const version = typeof bytes === 'string' ? utf8(bytes) : bytes;
  const world = new World(author, { asset: { name: name ?? 'Harbor at dawn' } });
  world.entry((s) => world.version(s, version, mediaType));
  return { author, world, version, entries: world.entries, mediaType };
}
export const history = (author) => ({ did: author.did, log: author.log(), source: 'signer/did.jsonl', obtained: OBTAINED });
/** Read a file with the author's DID history supplied, so no request is needed. */
export const read = (t, p, file, options = {}) => t.adapter.readCarried(file, { histories: [history(p.author), ...(p.signers ?? []).map(history)], ...options });

export function passes(t, what, r, p) {
  t.ok(r.overall === 'verified', `${what}: the file is ${r.overall} (${r.reason}), expected verified`);
  t.ok(r.version && digest(r.version) === digest(p.version), `${what}: the version's bytes are not restored exactly`);
  t.axes(r.report ?? {}, { outcome: 'verified', state: 'valid-as-of' }, what);
  t.equal(r.report?.checkpoint, p.entries.at(-1).versionId, `${what}: checkpoint`);
}
export const none = (t, what, r) => { t.ok(!r.carrier, `${what}: read as a ${r.carrier} carrier, expected none`); t.ok(r.overall !== 'verified', `${what}: the file passed`); };
export const badLog = (t, what, r, carrier) => { t.equal(r.carrier, carrier, `${what}: carrier`); t.equal(r.log, 'invalid', `${what}: the carried log`); t.ok(r.overall !== 'verified', `${what}: the file passed`); };
export const failed = (t, what, r) => { t.ok(r.overall === 'failed', `${what}: the file is ${r.overall}, expected failed`); t.ok(!!r.reason, `${what}: no reason is given`); };

/** What `write` gives, or null when it refuses. */
export async function attempt(run) { try { return { bytes: await run() }; } catch (e) { return { refused: String(e?.message ?? e) }; } }
export async function writes(t, what, p) {
  const got = await attempt(() => t.adapter.writeCarried(p.version, p.entries, { disclosed: true }));
  if (!t.ok(!!got.bytes, `${what}: the writer refused (${got.refused})`)) return null;
  const r = await read(t, p, got.bytes);
  passes(t, what, r, p);
  return got.bytes;
}
export async function wontWrite(t, what, p, version = p.version, options = {}) {
  const got = await attempt(() => t.adapter.writeCarried(version, p.entries, { disclosed: true, ...options }));
  t.ok(!!got.refused, `${what}: the writer wrote the file, expected a refusal`);
}
