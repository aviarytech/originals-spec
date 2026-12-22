// Shorthand the case files share.
import { World, Signer, webvh, evidence, anchored, bundleEvidence, jcs, logBytes } from '../lib/world.mjs';
export * from '../lib/world.mjs';
export { row } from '../lib/harness.mjs';

/** A did:webvh author and an Original with a genesis and one edit. */
export function start(options = {}) {
  const author = options.author ?? webvh();
  const world = new World(author, options.world);
  if (options.edit !== false) world.edit('version 2');
  return { author, world };
}
const people = (author, made) => [author, ...(made?.signers ?? [])];

/**
 * The entry `make(world, author)` appends must be rejected. `make` returns the
 * entry, or `{ entry, signers, log }` when other signers or raw bytes matter.
 */
export async function refuses(t, what, make, { rules, identity, ...options } = {}) {
  const { author, world } = start(options);
  const made = await make(world, author);
  const entry = made?.entry ?? made;
  const r = await t.report(evidence(world, { histories: people(author, made), ...(made?.log ? { logs: [made.log] } : {}) }));
  t.rejected(r, entry?.versionId ? entry : null, { rules, identity }, what);
  if (entry?.versionId) t.ok(r.checkpoint !== entry.versionId, `${what}: the checkpoint is the broken entry`);
  return r;
}
/** The entry `make` appends must be accepted and the Original verified. */
export async function accepts(t, what, make, { axes = {}, ...options } = {}) {
  const { author, world } = start(options);
  const made = await make(world, author);
  const entry = made?.entry ?? made ?? world.head;
  const r = await t.report(evidence(world, { histories: people(author, made), ...(made?.log ? { logs: [made.log] } : {}) }));
  t.verified(r, what);
  t.status(r, entry, 'accepted', what);
  t.axes(r, axes, what);
  return r;
}
/** A genesis entry built from `options` must be refused. */
export async function refusesGenesis(t, what, options, rules) {
  const world = new World(options.author ?? webvh(), options);
  const r = await t.report(evidence(world));
  t.ok(r.axes?.outcome === 'invalid', `${what}: outcome is ${r.axes?.outcome}, expected invalid`);
  t.ok(t.label(r, world.head)?.status !== 'accepted', `${what} was accepted`);
  return r;
}

/** An anchored Original whose later publication must be `status`, with the state it leaves. */
export async function later(t, what, change, status, { options = {}, publish = {}, evidence: ev = {}, setup } = {}) {
  const a = anchored(options);
  const context = setup ? await setup(a) : undefined;
  const made = await change(a, context);
  const entry = made.entry ?? made;
  if (!made.published) a.chain.publish(a.world, a.sat, [entry], publish);
  const r = await t.report(a.chain.evidence(a.world, { histories: [a.author, ...(made.signers ?? [])], ...ev, ...(made.evidence ?? {}) }));
  const label = t.label(r, entry)?.status;
  if (status === 'rejected') t.ok(label === 'rejected', `${what} is ${label ?? 'not listed'}, expected rejected`);
  else t.status(r, entry, status, what);
  if (['rejected', 'unverifiable', 'ignored', 'waiting'].includes(status)) {
    // A bad inscription after the anchor changes nothing: the accepted state stays current (P9.12, P9.15).
    t.axes(r, { bitcoin: 'anchored', state: 'current', outcome: 'verified' }, what);
    t.ok(r.checkpoint !== entry.versionId, `${what}: the checkpoint is the broken entry`);
  } else if (status === 'accepted') {
    t.axes(r, { bitcoin: 'anchored', state: 'current', outcome: 'verified' }, what);
    t.equal(r.checkpoint, entry.versionId, `${what}: checkpoint`);
  }
  return { r, entry, ...a };
}
/** An anchoring publication that must not anchor: no holder and no anchored state. */
export async function noAnchor(t, what, options, { evidence: ev = {}, bitcoin = 'not-anchored' } = {}) {
  const a = typeof options === 'function' ? await options() : anchored(options);
  const r = await t.report(a.chain.evidence(a.world, { histories: [a.author, ...(a.signers ?? [])], ...ev }));
  t.ok(r.axes?.bitcoin === bitcoin, `${what}: bitcoin is ${r.axes?.bitcoin}, expected ${bitcoin}`);
  t.ok(!r.bitcoin, `${what}: a holder is reported`);
  t.ok(t.label(r, a.world.head)?.status !== 'accepted', `${what}: the anchoring entry was accepted`);
  return { r, ...a };
}
export async function anchors(t, what, options, { evidence: ev = {}, axes = {} } = {}) {
  const a = typeof options === 'function' ? await options() : anchored(options);
  const r = await t.report(a.chain.evidence(a.world, { histories: [a.author, ...(a.signers ?? [])], ...ev }));
  t.axes(r, { bitcoin: 'anchored', outcome: 'verified', state: 'current', ...axes }, what);
  t.equal(r.checkpoint, a.world.head.versionId, `${what}: checkpoint`);
  t.ok(r.bitcoin?.sat === `did:btco:reg:${a.sat}`, `${what}: sat is ${r.bitcoin?.sat}`);
  return { r, ...a };
}
export const grant = (signer, allowed = {}) => ({ did: signer.did, name: false, metadata: false, resource: false, ...allowed });

/**
 * The world's log with its last line edited as text. The entry is signed over
 * the value a lenient parser would read, so only the written form is wrong.
 */
export function lineOf(w, edit) {
  const lines = w.entries.map((e) => jcs(e));
  const before = lines.at(-1);
  lines[lines.length - 1] = edit(before);
  if (lines.at(-1) === before) throw new Error('the raw edit changed nothing');
  return logBytes(lines);
}

/** As the only input, the archive must be unusable: nothing inside it is read. */
export async function unusable(t, what, world, bytes) {
  const r = await t.report(bundleEvidence(world, bytes));
  t.ok(!r.entries?.some((e) => e.status === 'accepted'), `${what}: entries inside it were accepted`);
  t.ok(r.checkpoint === null, `${what}: a checkpoint is reported`);
  t.diagnostic(r, 'input-unusable', { kind: 'input', id: 'bundle' }, 'P7.17');
}
export async function usable(t, what, world, bytes) {
  const r = await t.report(bundleEvidence(world, bytes));
  t.verified(r, what);
  t.noDiagnostic(r, 'input-unusable');
  t.equal(r.checkpoint, world.head.versionId, `${what}: checkpoint`);
  return r;
}

/** Two verifying logs of one signer that fork after version `at`. */
export function forked(signer, at = signer.entries.length) {
  const other = Object.assign(Object.create(Signer.prototype), signer, { entries: signer.entries.slice(0, at) }); other.replaceKey(); return other;
}
