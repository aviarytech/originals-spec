// Evidence sets from the published vectors (P14.26), with the input bytes read
// from the files each input names. Used as a reader would be given them.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, utf8 } from './world.mjs';
import { parseEnvelope } from '../../vectors/tools/verify-lib.mjs';

const VECTORS = join(dirname(fileURLToPath(import.meta.url)), '../../vectors');
export const ROOT = join(VECTORS, 'og-1.0-draft.1');
export const bytesOf = (path) => new Uint8Array(readFileSync(join(ROOT, path)));
export const jsonOf = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
export const NAMES = ['genesis', 'local', 'missing-resource', 'deactivated', 'bitcoin', 'anchor-absent'];

/** One vector: its evidence set with bytes, and its expected report. */
export function vector(name) {
  const set = jsonOf(`${name}/evidence-set.json`);
  const sat = existsSync(join(ROOT, name, 'sat-read.json')) ? bytesOf(`${name}/sat-read.json`) : null;
  const chain = existsSync(join(ROOT, name, 'chain.json')) ? jsonOf(`${name}/chain.json`) : null;
  // Every file that could hold an input's bytes, by digest: inputs are found by what they are, not by where.
  const files = new Map();
  const add = (b) => files.set(digest(b), b);
  for (const f of walk(join(ROOT))) add(new Uint8Array(readFileSync(f)));
  if (sat) add(sat);
  const inputs = set.inputs.map((x) => {
    const bytes = files.get(x.digest);
    if (!bytes) throw new Error(`${name}: no file has the digest of ${x.source}`);
    return { ...x, bytes };
  });
  return { evidence: { ...set, inputs }, expected: jsonOf(`${name}/expected-report.json`), chain };
}
import { readdirSync } from 'node:fs';
function* walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) yield* walk(p); else yield p; } }

/** The entries of the mainnet Original of 1 November 2026, written before `did:og`. */
export function priorFormatLog() {
  const dir = join(VECTORS, 'prior-format');
  const chain = JSON.parse(readFileSync(join(dir, 'chain.json'), 'utf8'));
  const text = chain.inscriptions.map((x) => {
    const tx = Buffer.from(readFileSync(join(dir, x.transaction), 'utf8').trim(), 'hex');
    const at = tx.indexOf(Buffer.from([0x00, 0x63, 0x03, 0x6f, 0x72, 0x64]));
    // Envelope fields, then an empty push, then the body pushes up to OP_ENDIF.
    let i = at + 6; const body = []; let inBody = false;
    const pull = () => { const o = tx[i++]; let n = o; if (o === 0x4c) n = tx[i++]; else if (o === 0x4d) { n = tx.readUInt16LE(i); i += 2; } const d = tx.subarray(i, i + n); i += n; return d; };
    while (tx[i] !== 0x68) { const d = pull(); if (inBody) body.push(d); else if (d.length === 0) inBody = true; else pull(); }
    return Buffer.concat(body).toString('utf8');
  });
  return { chain, bytes: utf8(text.map((t) => (t.endsWith('\n') ? t : t + '\n')).join('')), did: chain.did };
}
export { parseEnvelope };
