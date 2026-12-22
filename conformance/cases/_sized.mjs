import { jcs, utf8 } from './_kit.mjs';

/** An entry whose JCS form is exactly `size` UTF-8 bytes, padded with `fill`. */
export function sized(w, size, { fill = 'a', change = (s, pad) => { s.asset.metadata = { pad }; }, ...options } = {}) {
  let n = size - 1500; const start = Date.parse(w.head.versionTime) + 1000;
  const width = utf8(fill).length;
  for (let i = 0; i < 100; i++) {
    const time = new Date(start + 1 + i).toISOString().replace(/0Z$/, '1Z'); // signatures vary in length, so try another
    const extra = n % width; const e = w.entry((s) => change(s, fill.repeat(Math.floor(n / width)) + 'a'.repeat(extra)), { ...options, time, push: false });
    const have = utf8(jcs(e)).length;
    if (have === size) { w.entries.push(e); return e; }
    n += size - have;
  }
  throw new Error('no entry of that size');
}
