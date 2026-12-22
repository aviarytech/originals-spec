// Section 8: what a fetcher refuses (P8.5, P14.13). The adapter's `fetch`
// takes a resolver and a transport, so nothing here touches a network.
import { row, webvh, utf8 } from './_kit.mjs';

const PUBLIC = '93.184.216.34', MiB = 1024 * 1024;
const at = 'https://files.example.com/a/did.jsonl';
async function* chunks(size, chunk = MiB) { const b = new Uint8Array(chunk); for (let left = size; left > 0; left -= chunk) yield left < chunk ? b.subarray(0, left) : b; }
/** A fetch over a pretend network that records every address asked and connected to. */
async function get(t, locator, kind = 'log', { resolve = () => [PUBLIC], respond = () => ({ body: chunks(10) }) } = {}) {
  const seen = { hosts: [], addresses: [], urls: [] };
  const r = await t.adapter.fetch(locator, kind, {
    resolve: async (host) => { seen.hosts.push(host); return resolve(host, seen.hosts.length); },
    transport: async (q) => { seen.addresses.push(q.address); seen.urls.push(String(q.url)); const got = await respond(q); return { status: 200, headers: {}, ...got }; },
  });
  return { ...r, seen };
}
const f = (id, title, run, options) => row(id, title, run, { needs: 'fetch', ...options });
const refused = (t, what, r, connections) => {
  t.equal(r.status, 'refused', what); t.ok(!!r.reason, `${what}: no reason is given`); t.ok(!r.bytes, `${what}: bytes were handed on`);
  if (connections !== undefined) t.equal(r.seen.addresses.length, connections, `${what}: connections made`);
};
const fetched = (t, what, r, size) => { t.equal(r.status, 'fetched', `${what} (${r.reason ?? ''})`); if (size !== undefined) t.equal(r.bytes?.length, size, `${what}: bytes`); };
const caps = async (t, kind, size) => {
  fetched(t, `${size} bytes`, await get(t, at, kind, { respond: () => ({ body: chunks(size) }) }), size);
  refused(t, `${size + 1} bytes`, await get(t, at, kind, { respond: () => ({ body: chunks(size + 1) }) }));
};

f('T8-001', 'a log past the cap', async (t) => {
  refused(t, 'a log that never ends', await get(t, at, 'log', { respond: () => ({ body: chunks(1024 * MiB) }) }));
  refused(t, 'a log whose stated length is small', await get(t, at, 'log', { respond: () => ({ headers: { 'content-length': '10' }, body: chunks(17 * MiB) }) }));
  fetched(t, 'a small log', await get(t, at), 10);
});
f('T8-002', 'a private address, resolved or redirected to', async (t) => {
  for (const a of ['10.0.0.1', '172.16.0.1', '192.168.1.1', '127.0.0.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '::1', 'fe80::1', 'fc00::1', '::ffff:10.0.0.1']) refused(t, `a host at ${a}`, await get(t, at, 'log', { resolve: () => [a] }), 0);
  refused(t, 'one public and one private address', await get(t, at, 'log', { resolve: () => [PUBLIC, '10.0.0.1'] }), 0);
  for (const status of [301, 302, 303, 307, 308]) refused(t, `a ${status} to a private address`, await get(t, at, 'log', { respond: () => ({ status, headers: { location: 'https://10.0.0.1/did.jsonl' }, body: chunks(10) }) }), 1);
  refused(t, 'plain HTTP', await get(t, at.replace('https', 'http')), 0);
});
f('T8-007', 'a locator that names an address', async (t) => {
  for (const h of [PUBLIC, '127.0.0.1', '[::1]', '[2606:2800:220:1:248:1893:25c8:1946]', '2130706433', '0x7f.1', '127.1']) refused(t, h, await get(t, `https://${h}/did.jsonl`), 0);
});
f('T8-008', 'a host whose address changes between the check and the connection', async (t) => {
  const r = await get(t, at, 'log', { resolve: (_, n) => [n === 1 ? PUBLIC : '10.0.0.1'] });
  t.ok(r.seen.addresses.every((a) => a === PUBLIC), `connected to ${r.seen.addresses.join()}`);
  t.ok(r.status === 'refused' || r.seen.addresses.length === 1, 'fetched without the address it checked');
});
f('T8-009', 'percent-encoded locators', async (t) => {
  for (const p of ['a/%2e%2e/did.jsonl', 'a/.%2E/did.jsonl', 'a%2f..%2fdid.jsonl', 'a/%zz/did.jsonl']) refused(t, p, await get(t, `https://files.example.com/${p}`), 0);
  refused(t, 'an encoded address', await get(t, 'https://%31%32%37.0.0.1/did.jsonl'), 0);
  fetched(t, 'an encoded space', await get(t, 'https://files.example.com/a%20b/did.jsonl'));
});
const slowly = (ms) => async (q) => ({ body: (async function* () { yield utf8('a'); await new Promise((r) => { const h = setTimeout(r, ms); q.signal?.addEventListener?.('abort', () => { clearTimeout(h); r(); }); }); if (q.signal?.aborted) throw new Error('aborted'); yield utf8('b'); })() });
f('T8-010', 'fetches on either side of 15 seconds', async (t) => {
  const started = Date.now();
  const [ok, late, silent] = await Promise.all([
    get(t, at, 'log', { respond: slowly(13_500) }), get(t, at, 'log', { respond: slowly(18_000) }),
    get(t, at, 'log', { respond: (q) => new Promise((_, no) => { const h = setTimeout(() => no(new Error('nobody gave up')), 18_000); q.signal?.addEventListener?.('abort', () => { clearTimeout(h); no(new Error('aborted')); }); }) }),
  ]);
  fetched(t, '13.5 seconds', ok, 2); refused(t, '18 seconds', late); refused(t, 'a server that never answers', silent);
  t.ok(Date.now() - started < 17_500, 'the slow fetch was not abandoned at 15 seconds');
});
f('T8-011', 'resources of 64 MiB and one byte more', (t) => caps(t, 'resource', 64 * MiB));
f('T8-012', 'logs of 16 MiB and one byte more', (t) => caps(t, 'log', 16 * MiB));
f('T5-044', 'an old DID location that redirects to the new host', async (t) => {
  const a = webvh(); const r = await get(t, `https://${a.domain}/.well-known/did.jsonl`, 'signer-history', { respond: () => ({ status: 301, headers: { location: 'https://new.example.net/.well-known/did.jsonl' }, body: chunks(0) }) });
  refused(t, 'the redirect', r, 1); t.ok(!r.seen.hosts.includes('new.example.net'), 'the new host was looked up');
});
