// Bundles as a reader meets them (P7.5, P14.10): the archive's bounds and form,
// the manifest, and what an unusable bundle leaves behind.
import { row, start, evidence, bundle, bundleEvidence, zipOf, itemsOf, utf8, jcs, freshKey, usable, unusable } from './_kit.mjs';

/** A bundle's archive with its items edited. The items are otherwise valid. */
const edited = (world, change = (x) => x, options) => zipOf(change(itemsOf(bundle(world, { ...options, pack: (c) => c }))));
const text = utf8('extra');

/** Each fault beside the same archive without it. */
const faults = (id, title, list) => row(id, title, async (t) => {
  const { world } = start();
  await usable(t, 'the same bundle without the fault', world, edited(world));
  for (const [what, change, options] of list(world)) await unusable(t, what, world, edited(world, change, options));
});

faults('T14-019', 'A compressed entry, or a name over 255 bytes', () => [
  ['a compressed entry', (xs) => xs.map((x) => (x.name === 'asset/did.jsonl' ? { ...x, method: 8 } : x))],
  ['a name of 256 bytes', (xs) => [...xs, { name: 'resources/' + 'z'.repeat(246), data: text }]],
]);
faults('T14-025', 'A name that is not UTF-8, or an entry that is not a regular file', () => [
  ['a name that is not UTF-8', (xs) => [...xs, { nameBytes: Uint8Array.of(...utf8('resources/'), 0xff, 0xfe), data: text }]],
  ['an entry with a directory mode', (xs) => xs.map((x) => (x.name.startsWith('resources/') ? { ...x, mode: 0o040755 } : x))],
  ['an entry with a device mode', (xs) => xs.map((x) => (x.name.startsWith('resources/') ? { ...x, mode: 0o020644 } : x))],
]);
faults('T7-011', 'A symbolic link, a .. path or a duplicate entry', () => [
  ['a symbolic link', (xs) => xs.map((x) => (x.name.startsWith('resources/') ? { ...x, mode: 0o120777, data: utf8('/etc/passwd') } : x))],
  ['a .. path', (xs) => [...xs, { name: 'resources/../../escape', data: text }]],
  ['a duplicate entry', (xs) => [...xs, xs.find((x) => x.name === 'asset/did.jsonl')]],
]);
faults('T7-062', 'An entry whose name is an absolute path', () => [['an absolute path', (xs) => [{ name: '/tmp/escape', data: text }, ...xs]]]);

faults('T14-077', 'A manifest whose checkpoint or head does not fit the log', (w) => [
  ['a checkpoint that is not an entry', undefined, { manifest: { checkpoint: `2-${w.head.versionId.slice(3).split('').reverse().join('')}` } }],
  ['a head that is not the last entry', undefined, { manifest: { checkpoint: w.entries[0].versionId, head: w.entries[0].versionId } }],
]);
faults('T14-109', 'The archive layout from before D23', () => [
  ['originals-evidence.json with originals-evidence/0.1', (xs) => xs.map((x) => (x.name === 'originals-bundle.json' ? { name: 'originals-evidence.json', data: utf8(jcs({ ...JSON.parse(new TextDecoder().decode(x.data)), format: 'originals-evidence/0.1' })) } : x))],
]);

row('T5-040', 'A moved author, bundled, read by a fresh reader, then edited further', async (t) => {
  const { author, world } = start();
  const key = freshKey('moved');
  author.move('moved.example.net', { 'key-9': key }); author.key = key;
  world.edit('after the move');
  const loose = await t.report(evidence(world));
  t.verified(loose, 'the moved author from loose files');
  const packed = await usable(t, 'the moved author from a bundle', world, bundle(world));
  const plain = (r) => ({ axes: r.axes, entries: r.entries, checkpoint: r.checkpoint });
  t.equal(plain(packed), plain(loose), 'the bundle and the loose files give the same result');
  t.axes(packed, { authority: 'current', identity: 'complete' });
  const next = world.edit('continued by the new key');
  const r = await t.report(bundleEvidence(world, bundle(world)));
  t.verified(r, 'the continued Original'); t.status(r, next, 'accepted');
  t.equal(t.label(r, next)?.authority, 'current-key', 'authority of the continued entry');
});
