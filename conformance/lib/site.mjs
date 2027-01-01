// Test websites for the cases that fetch (7.3, 7.5, part 10). They run on this
// computer only. A program reaches them through the `network` of the evidence:
// made-up answers for name lookups, and a local port that stands for each address.
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createServer } from 'node:https';
import { concat, utf8 } from './make.mjs';

// ---------- certificates, made for one run and thrown away ----------
const der = (tag, ...parts) => { const body = concat(...parts), n = body.length; return concat(Uint8Array.of(tag, ...(n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255])), body); };
const seq = (...p) => der(0x30, ...p), octets = (...p) => der(4, ...p), yes = der(1, Uint8Array.of(255));
const oid = (s) => { const [a, b, ...rest] = s.split('.').map(Number); return der(6, Uint8Array.of(a * 40 + b, ...rest.flatMap((n) => { const out = [n & 127]; while ((n = Math.floor(n / 128))) out.unshift(128 | (n & 127)); return out; }))); };
const called = (name) => seq(der(0x31, seq(oid('2.5.4.3'), der(12, utf8(name)))));
const when = (days) => der(23, utf8(new Date(Date.now() + days * 864e5).toISOString().replace(/^..|[-:T]|\.\d+/g, '')));
const pem = (b) => `-----BEGIN CERTIFICATE-----\n${Buffer.from(b).toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
const ipBytes = (ip) => { if (!ip.includes(':')) return Uint8Array.from(ip.split('.').map(Number)); const [a, b = ''] = ip.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, ...d) => `${(d[0] * 256 + +d[1]).toString(16)}:${(d[2] * 256 + +d[3]).toString(16)}`).split('::').map((h) => h.split(':').filter(Boolean)), all = ip.includes('::') ? [...a, ...Array(8 - a.length - b.length).fill('0'), ...b] : a; return Uint8Array.from(all.flatMap((h) => { const n = parseInt(h, 16); return [n >> 8, n & 255]; })); };
const isIp = (n) => n.includes(':') || /^[\d.]+$/.test(n);
function certificate(name, keys, issuer, names) {
  const spki = keys.publicKey.export({ type: 'spki', format: 'der' }), id = (k) => createHash('sha1').update(k.publicKey.export({ type: 'spki', format: 'der' })).digest(), ecdsa = seq(oid('1.2.840.10045.4.3.2')), ext = (n, value, critical) => seq(oid(n), ...(critical ? [yes] : []), octets(value));
  const extensions = [
    names ? ext('2.5.29.19', seq(), true) : ext('2.5.29.19', seq(yes), true), ext('2.5.29.15', names ? der(3, Uint8Array.of(7, 0x80)) : der(3, Uint8Array.of(1, 6)), true),
    ext('2.5.29.14', octets(id(keys))), ext('2.5.29.35', seq(der(0x80, id(issuer.keys)))),
    ...(names ? [ext('2.5.29.37', seq(oid('1.3.6.1.5.5.7.3.1'))), ext('2.5.29.17', seq(...names.map((n) => (isIp(n) ? der(0x87, ipBytes(n)) : der(0x82, utf8(n))))))] : []),
  ];
  const body = seq(der(0xa0, der(2, Uint8Array.of(2))), der(2, concat(Uint8Array.of(1), randomBytes(8))), ecdsa, called(issuer.name), seq(when(-1), when(30)), called(name), spki, der(0xa3, seq(...extensions)));
  return pem(seq(body, ecdsa, der(3, Uint8Array.of(0), sign('sha256', body, issuer.keys.privateKey))));
}
const fresh = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const authority = (name) => { const keys = fresh(), a = { name, keys }; return { ...a, cert: certificate(name, keys, a) }; };
const TRUSTED = authority('Originals test authority'), STRANGER = authority('An authority nobody trusts');
function credentials(names, by) { const keys = fresh(); return { key: keys.privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: certificate(names[0], keys, by, names) }; }

// ---------- websites ----------
/** Public addresses, as far as a program can tell. Nothing is ever sent to them: each stands for a local port. */
let n = 99;
export const publicAddress = () => `192.0.43.${++n}`;
export class Net {
  constructor() { this.servers = []; this.lookup = {}; this.connect = {}; }
  /**
   * One server at `address`. `pages` maps a host and a path, such as
   * `a.example/x`, to bytes or to a function of the request and the response.
   * It keeps every connection and every request it gets. `plain` counts the
   * ones that did not use TLS.
   */
  async serve(pages, { address = publicAddress(), names = [...new Set(Object.keys(pages).map((p) => p.split('/')[0]))], lookup = true, stranger = false, certified = [...names, address] } = {}) {
    const seen = { address, connections: 0, plain: 0, requests: [], pages };
    const server = createServer(credentials(certified, stranger ? STRANGER : TRUSTED), (q, a) => {
      const path = `${q.headers.host.toLowerCase().replace(/:443$/, '')}${q.url}`; seen.requests.push(path);
      const page = Object.hasOwn(pages, path) ? pages[path] : null;
      if (typeof page === 'function') return page(q, a);
      a.writeHead(page ? 200 : 404, { 'content-type': 'application/octet-stream' }); a.end(q.method === 'HEAD' ? undefined : page ?? 'not here');
    });
    server.on('connection', () => { seen.connections++; }); server.on('tlsClientError', (e) => { if (e.code === 'ERR_SSL_HTTP_REQUEST') seen.plain++; });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    this.servers.push(server); this.connect[address] = server.address().port;
    if (lookup) for (const name of names) if (!isIp(name)) this.lookup[name] = [[address]];
    return seen;
  }
  /** What a program is told. `lookup`: for each name, the answer to the first lookup, to the second, and so on; the last one stays. */
  get network() { return { authority: TRUSTED.cert, lookup: this.lookup, connect: this.connect }; }
  async close() { for (const s of this.servers) { s.closeAllConnections?.(); await new Promise((done) => s.close(done)); } }
}
