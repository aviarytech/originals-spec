// Part 10: the limits of a fetch. These cases wait for the time limit, so they take a while.
import { utf8 } from '../lib/make.mjs';
import { folder, online, SITE, status, visit, web } from './_web.mjs';

const MiB = 1024 * 1024, later = (ms) => new Promise((done) => setTimeout(done, ms));
/** An Original whose file the website sends in a way of its own. There is one such file in a visit, because a reader may stop the whole visit at a limit. */
async function sent(t, net, bytes, send) {
  const o = web({ file: bytes }), pages = folder(o, [bytes]), name = Object.keys(pages).at(-1); if (send) pages[name] = (q, a) => (q.method === 'HEAD' ? (a.writeHead(200), a.end()) : send(a));
  await net.serve(pages); return visit(t, net, o);
}
const fits = (t, r, bytes, what) => { t.is(r, 'result', 'verified', what); status(t, r, bytes, 'latest', what); }, over = (t, r, bytes, what) => { t.is(r, 'result', ['verified', 'incomplete'], what); status(t, r, bytes, 'missing', what); };
const drained = (a) => Promise.race([new Promise((d) => a.once('drain', d)), new Promise((d) => a.once('close', d))]);
const inParts = (b) => async (a) => { a.writeHead(200); for (let i = 0; i < b.length && !a.destroyed; i += MiB) if (!a.write(b.subarray(i, i + MiB))) await drained(a); a.end(); };
online('10', 'a fetched file of 64 MiB', async (t, net) => { const b = new Uint8Array(64 * MiB); fits(t, await sent(t, net, b, inParts(b)), b, 'the file'); });
online('10', 'a fetched file of 64 MiB and one byte', async (t, net) => { const b = new Uint8Array(64 * MiB + 1); over(t, await sent(t, net, b, inParts(b)), b, 'a file that does not say how long it is'); over(t, await sent(t, net, b), b, 'a file that says how long it is'); });
online('10', 'a fetched file that does not end', async (t, net) => {
  const b = utf8('endless'), part = new Uint8Array(MiB), given = []; // what each request was given, in MiB
  const pour = async (a) => { const n = given.push(0) - 1; a.writeHead(200); while (!a.destroyed && given[n] < 1024) { given[n]++; if (!a.write(part)) await drained(a); } a.end(); };
  over(t, await sent(t, net, b, pour), b, 'the file'); await later(500); t.ok(given.every((n) => n < 128), `the reader went on for ${Math.max(0, ...given)} MiB`);
});
online('10', 'a fetch that takes 10 seconds', async (t, net) => { const b = utf8('slow'); fits(t, await sent(t, net, b, async (a) => { await later(10_000); a.end(b); }), b, 'the file'); });
const SLOW = {
  'never gets an answer': async (a) => { await later(40_000); a.end('x'); },
  'gets a byte at a time': async (a, b) => { a.writeHead(200, { 'content-length': b.length }); for (const c of b) { if (a.destroyed) return; a.write(Uint8Array.of(c)); await later(600); } a.end(); }, // 36 seconds, and never long without a byte
};
for (const [what, send] of Object.entries(SLOW)) online('10', `a fetch that ${what}`, async (t, net) => {
  const b = utf8('x'.repeat(60)), from = Date.now(); over(t, await sent(t, net, b, (a) => send(a, b)), b, 'the file');
  const seconds = (Date.now() - from) / 1000; t.ok(seconds < 25, `the reader answered after ${Math.round(seconds)} seconds`);
});
