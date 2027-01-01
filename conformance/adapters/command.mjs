// Any implementation, in any language, that can run as a command. The command
// reads one JSON object per line and answers each with one line of JSON:
//
//   ORIGINALS_READER="python3 my_reader.py" node conformance/run.mjs --adapter conformance/adapters/command.mjs
//
// The first line is {"hello":true}. Its answer says what the reader can do:
//   {"name": "…", "gives": ["result", …], "warnings": ["branches", …], "can": ["check", …]}
// `gives` and `warnings` name the parts of a report it fills in (README.md);
// leave one out when it fills in all of them. Every other line is
// {"call": "check", "with": [evidence]}. All bytes are base64, as {"b64": "…"}.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const pack = (_, v) => (v instanceof Uint8Array ? { b64: Buffer.from(v).toString('base64') } : v);
const unpack = (_, v) => (v && typeof v === 'object' && typeof v.b64 === 'string' ? new Uint8Array(Buffer.from(v.b64, 'base64')) : v);

export default async function command() {
  if (!process.env.ORIGINALS_READER) throw new Error('set ORIGINALS_READER to the command that runs the reader');
  const p = spawn(process.env.ORIGINALS_READER, { shell: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]();
  const ask = async (o) => {
    // Buffer has a toJSON of its own, so bytes are packed before JSON sees them.
    p.stdin.write(JSON.stringify(walk(o)) + '\n');
    const { value, done } = await lines.next();
    if (done) throw new Error('the reader stopped');
    const r = JSON.parse(value, unpack);
    if (r?.error) throw new Error(`the reader failed: ${r.error}`);
    return r;
  };
  const walk = (v) => { const x = pack(null, v); if (x !== v) return x; if (Array.isArray(v)) return v.map(walk); return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, y]) => [k, walk(y)])) : v; };
  const hello = await ask({ hello: true });
  const calls = Object.fromEntries((hello.can ?? ['check']).map((name) => [name, (...args) => ask({ call: name, with: args })]));
  return { name: hello.name, gives: hello.gives, warnings: hello.warnings, tells: hello.tells, ...calls, close: () => { p.stdin.end(); } };
}
