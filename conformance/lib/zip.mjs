// A small ZIP writer that can also write bad ZIP files, and a strict reader for the ones a program makes (6.5, 6.6).
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { concat, utf8 } from './make.mjs';

const le = (n, v) => { const b = new Uint8Array(n); for (let i = 0, x = v; i < n; i++, x = Math.floor(x / 256)) b[i] = x % 256; return b; };
const num = (b, at, n) => { let v = 0; for (let i = n; i--;) v = v * 256 + b[at + i]; return v; };
const LINK = 0o120777;

/** The parts that a file's own header and its line in the list both hold. */
const about = (f) => concat(le(2, f.flags), le(2, f.method), le(4, 0x5c210000), le(4, f.crc), le(4, f.packed), le(4, f.size), le(2, utf8(f.name).length));
/**
 * A ZIP file. Each entry is `{ name, bytes }`, and may have:
 *   deflate: pack the bytes         stream: sizes after the data, as a program that writes as it goes does
 *   extra:   bytes of an extra field    link: mark it as a symbolic link
 *   own:     changes to its own header  list: changes to its line in the list
 *   hidden:  leave it out of the list   sameAs: no data of its own, the list points at that entry's
 */
export function zip(entries, { comment = '' } = {}) {
  const parts = [], lines = [], starts = new Map(); let at = 0;
  const put = (b) => { parts.push(b); at += b.length; };
  for (const e of entries) {
    const bytes = e.bytes ?? new Uint8Array(), data = e.data ?? (e.deflate ? deflateRawSync(bytes, { level: 1 }) : bytes), extra = e.extra ?? new Uint8Array();
    const f = { name: e.name, flags: 0x800 + (e.stream ? 8 : 0), method: e.deflate ? 8 : 0, crc: crc32(bytes), packed: data.length, size: bytes.length, ...e.both };
    const own = { ...f, ...(e.stream ? { crc: 0, packed: 0, size: 0 } : {}), ...e.own }, listed = { ...f, ...e.list };
    if (e.sameAs) starts.set(e.name, starts.get(e.sameAs));
    else {
      starts.set(e.name, at);
      put(concat(utf8('PK\x03\x04'), le(2, 20), about(own), le(2, extra.length), utf8(own.name), extra)); put(data);
      if (e.stream) put(concat(utf8('PK\x07\x08'), le(4, f.crc), le(4, f.packed), le(4, f.size)));
    }
    if (!e.hidden) lines.push(concat(utf8('PK\x01\x02'), le(2, 0x0314), le(2, 20), about(listed), le(2, extra.length), le(2, 0), le(2, 0), le(2, 0), le(4, (e.link ? LINK : e.name.endsWith('/') ? 0o040755 : 0o100644) * 65536), le(4, starts.get(e.name)), utf8(listed.name), extra));
  }
  const list = concat(...lines), note = utf8(comment);
  return concat(...parts, list, utf8('PK\x05\x06'), le(4, 0), le(2, lines.length), le(2, lines.length), le(4, list.length), le(4, at), le(2, note.length), note);
}

/** What a ZIP file holds, as a map from name to bytes. Throws when a reader that follows 6.6 would refuse it. */
export function unzip(b) {
  const no = (why) => { throw new Error(`not a bundle that 6.6 lets a reader open: ${why}`); }, text = (from, n) => new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(from, from + n)), is = (at, mark) => num(b, at, 4) === mark;
  let end = b.length - 22; while (end >= 0 && !(is(end, 0x06054b50) && end + 22 + num(b, end + 20, 2) === b.length)) end--;
  if (end < 0) no('it has no list at its end');
  const big = end >= 20 && is(end - 20, 0x07064b50) ? num(b, end - 12, 8) : null; if (big !== null && !is(big, 0x06064b50)) no('its list cannot be found'); // ZIP64
  const out = new Map(), spans = []; let at = big === null ? num(b, end + 16, 4) : num(b, big + 48, 8); const start = at;
  /** The 8 bytes that ZIP64 puts in an extra field for each of these numbers that is all ones. */
  const wide = (extra, values) => { for (let i = 0; i + 4 <= extra.length; i += 4 + num(extra, i + 2, 2)) if (num(extra, i, 2) === 1) { let j = i + 4; return values.map((v) => { if (v !== 0xffffffff) return v; j += 8; return num(extra, j - 8, 8); }); } return values; };
  for (let n = big === null ? num(b, end + 10, 2) : num(b, big + 32, 8); n--;) {
    if (!is(at, 0x02014b50)) no('its list cannot be read');
    const line = b.subarray(at, at + 46), name = text(at + 46, num(line, 28, 2)), [flags, method, crc] = [[8, 2], [10, 2], [16, 4]].map(([i, k]) => num(line, i, k));
    const extra = b.subarray(at + 46 + num(line, 28, 2), at + 46 + num(line, 28, 2) + num(line, 30, 2)), [size, packed, from] = wide(extra, [num(line, 24, 4), num(line, 20, 4), num(line, 42, 4)]);
    at += 46 + num(line, 28, 2) + num(line, 30, 2) + num(line, 32, 2);
    if (/^[/\\]|^[a-z]:|\\/i.test(name) || name.split('/').includes('..')) no(`the name ${name}`);
    if (out.has(name)) no(`${name} is there twice`);
    if (line[5] === 3 && Math.floor(num(line, 38, 4) / 65536) >> 12 === 0o12) no(`${name} is a link`);
    const has = (i, k) => num(b, from + i, k), data = from + 30 + has(26, 2) + has(28, 2), later = flags & 8, [ownSize, ownPacked] = wide(b.subarray(data - has(28, 2), data), [has(22, 4), has(18, 4)]);
    if (!is(from, 0x04034b50) || text(from + 30, has(26, 2)) !== name || has(8, 2) !== method || (!later && (has(14, 4) !== crc || ownPacked !== packed || ownSize !== size))) no(`the list describes ${name} differently`);
    const raw = b.subarray(data, data + packed), bytes = method === 0 ? raw : method === 8 ? inflateRawSync(raw) : no(`${name} is packed in a way this suite does not read`);
    if (bytes.length !== size || crc32(bytes) !== crc) no(`the list describes ${name} differently`);
    let to = data + packed; if (later) { const mark = is(to, 0x08074b50) ? 4 : 0; to += mark + (num(b, to + mark + 4, 8) === packed && num(b, to + mark + 12, 8) === size && num(b, to + mark + 8, 4) !== size ? 20 : 12); }
    spans.push([from, to]); out.set(name, new Uint8Array(bytes));
  }
  spans.sort((x, y) => x[0] - y[0]); let upto = 0;
  for (const [from, to] of [...spans, [start, start]]) { if (from < upto || Buffer.from(b.subarray(upto, from)).includes('PK\x03\x04')) no('it holds a file that its list leaves out, or two in one place'); upto = to; }
  return out;
}
