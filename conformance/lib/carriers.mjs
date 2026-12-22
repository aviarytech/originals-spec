// The three carriers of P14.14, built by hand so that cases can bend them.
import { utf8, concat, jcs, logBytes } from './world.mjs';

const FOOTER = Uint8Array.of(0x89, 0x4f, 0x52, 0x49, 0x47, 0x49, 0x4e, 0x41, 0x4c, 0x4c, 0x4f, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
export { FOOTER };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return new Uint8Array(b); };
/** A trailer (P14.15). `log` replaces the log's bytes, `length` the length it states. */
export const trailer = (version, entries, { log = logBytes(entries), length = log.length, footer = FOOTER } = {}) => concat(version, log, u64(length), footer);

export const XML = { open: '<!--', close: '-->' };
/** P14.16's table: every media type with a text block, and its comment. */
export const TEXT = {
  'text/plain': {}, 'text/markdown': XML, 'text/html': XML, 'application/xhtml+xml': XML, 'image/svg+xml': XML, 'application/xml': XML, 'text/xml': XML,
  'text/css': { open: '/*', close: '*/' },
  ...Object.fromEntries(['text/javascript', 'application/typescript', 'text/x-c', 'text/x-c++', 'text/x-java-source', 'text/x-go', 'text/x-rust', 'text/x-swift', 'text/x-kotlin'].map((m) => [m, { prefix: '// ' }])),
  ...Object.fromEntries(['text/x-python', 'text/x-shellscript', 'application/yaml', 'application/toml'].map((m) => [m, { prefix: '# ' }])),
  'application/sql': { prefix: '-- ' },
};
export const TRAILER = ['image/png', 'image/jpeg', 'image/gif', 'image/tiff', 'image/heic', 'audio/mp4', 'audio/wav', 'audio/aiff'];
export const JSON_MEMBER = ['application/json', 'application/geo+json'];
export const BEGIN = '=====BEGIN ORIGINAL=====', END = '=====END ORIGINAL=====';

/** The compact line of an entry with everything outside ASCII escaped, and the comment's closer or `--` too. */
export const asciiLine = (e, { open } = {}) => {
  let s = jcs(e).replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  if (open === '<!--') s = s.replaceAll('--', '-\\u002d');
  if (open === '/*') s = s.replaceAll('*/', '*\\u002f');
  return s;
};
/** The lines of a text block, before prefixes and line ends. */
export const blockLines = (entries, syntax) => [syntax.open, BEGIN, ...entries.map((e) => (typeof e === 'string' ? e : asciiLine(e, syntax))), END, syntax.close].filter((x) => x !== undefined);
/** A text block (P14.16). `lines` edits the block's lines; `prefixed` edits them once the prefix is on. */
export function textBlock(version, entries, syntax, { eol = '\n', before = '\n', last = eol, after = '', lines = (x) => x, prefixed = (x) => x } = {}) {
  const out = prefixed(lines(blockLines(entries, syntax)).map((l) => (syntax.prefix ?? '') + l));
  return concat(version, utf8(before + out.join(eol) + last + after));
}
/** A JSON member (P14.17) written as P14.17 tells a writer to: last, right after the last member's value or the `{`. */
export function jsonMember(version, entries, { value = JSON.stringify(entries), name = '"originalLog"' } = {}) {
  const text = Buffer.from(version).toString('utf8');
  const close = text.lastIndexOf('}');
  let at = close; while (/\s/.test(text[at - 1])) at--;
  const empty = text[at - 1] === '{';
  return utf8(text.slice(0, at) + (empty ? '' : ',') + `${name}:${value}` + text.slice(at));
}
/** The carrier P14.14 assigns a media type, applied to a version. */
export function carry(version, entries, mediaType, options) {
  const m = mediaType.toLowerCase();
  if (TRAILER.includes(m)) return trailer(version, entries, options);
  if (JSON_MEMBER.includes(m)) return jsonMember(version, entries, options);
  if (TEXT[m]) return textBlock(version, entries, TEXT[m], options);
  throw new Error(`no carrier for ${mediaType}`);
}
/** A small valid file of each type that has a carrier. */
export function sample(mediaType) {
  const m = mediaType.toLowerCase();
  const texts = {
    'text/plain': 'Harbor at dawn.\n', 'text/markdown': '# Harbor\n\nAt dawn.\n', 'text/html': '<!doctype html>\n<html><head><title>Harbor</title></head><body><p>At dawn.</p></body></html>\n',
    'application/xhtml+xml': '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Harbor</title></head><body><p>At dawn.</p></body></html>\n',
    'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>\n',
    'application/xml': '<?xml version="1.0"?>\n<harbor><at>dawn</at></harbor>\n', 'text/xml': '<harbor><at>dawn</at></harbor>\n', 'text/css': 'body { color: navy; }\n',
    'text/javascript': 'const harbor = "dawn";\n', 'application/typescript': 'const harbor: string = "dawn";\n', 'text/x-c': 'int main(void) { return 0; }\n', 'text/x-c++': 'int main() { return 0; }\n',
    'text/x-java-source': 'class Harbor { int dawn = 1; }\n', 'text/x-go': 'package harbor\n\nvar Dawn = 1\n', 'text/x-rust': 'fn main() { let dawn = 1; }\n', 'text/x-swift': 'let dawn = 1\n', 'text/x-kotlin': 'val dawn = 1\n',
    'text/x-python': 'dawn = 1\n', 'text/x-shellscript': '#!/bin/sh\necho dawn\n', 'application/yaml': 'harbor: dawn\n', 'application/toml': 'harbor = "dawn"\n', 'application/sql': 'SELECT 1;\n',
    'application/json': '{\n  "harbor": "dawn"\n}\n', 'application/geo+json': '{"type":"Point","coordinates":[-123.4,48.4]}\n',
  };
  if (texts[m]) return utf8(texts[m]);
  // A 1 by 1 PNG; for the other binary types, their opening bytes and some content: no reader of a carrier decodes them.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const starts = { 'image/jpeg': 'ffd8ffe000104a464946', 'image/gif': '474946383961', 'image/tiff': '49492a00', 'image/heic': '00000018667479706865696300000000', 'audio/mp4': '00000018667479704d344120', 'audio/wav': '52494646', 'audio/aiff': '464f524d' };
  return m === 'image/png' || !starts[m] ? new Uint8Array(png) : concat(new Uint8Array(Buffer.from(starts[m], 'hex')), new Uint8Array(40).fill(7));
}
