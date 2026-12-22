// The import bounds of P7.5 and P14.10 at their edges. These build large
// archives, so they have a file, and a process, of their own.
import { row, start, bundle, zipOf, itemsOf, utf8, digest, usable, unusable } from './_kit.mjs';

const extra = (data) => ({ name: `resources/${digest(data)}`, data });

row('T7-063', 'Archives of 20,000 and 20,001 entries', async (t) => {
  const { world } = start();
  const base = itemsOf(bundle(world, { pack: (c) => c }));
  const more = Array.from({ length: 20_001 - base.length }, (_, i) => extra(utf8(`file ${i}`)));
  await usable(t, '20,000 entries', world, zipOf([...base, ...more.slice(1)]));
  await unusable(t, '20,001 entries', world, zipOf([...base, ...more]));
});
row('T7-064', 'Archives whose entries total 512 MiB, and one byte more', async (t) => {
  const { world } = start();
  const base = itemsOf(bundle(world, { pack: (c) => c }));
  const MiB = 1024 * 1024;
  let left = 512 * MiB - base.reduce((n, x) => n + x.data.length, 0);
  const fill = [];
  for (let i = 0; left > 0; i++) { const n = Math.min(64 * MiB, left); const b = new Uint8Array(n); b[0] = i; b[1] = 7; fill.push(extra(b)); left -= n; }
  await usable(t, 'entries totalling 512 MiB', world, zipOf([...base, ...fill]));
  await unusable(t, 'entries totalling one byte more', world, zipOf([...base, ...fill, extra(Uint8Array.of(1))]));
});
