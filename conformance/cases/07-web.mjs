// Part 7: an Original on a website, and a reader that fetches.
import { rule } from '../lib/harness.mjs';
import { clone, digest, evidence, jcs, logBytes, Original, spoil, utf8, Website } from '../lib/make.mjs';
import { strict } from '../lib/judge.mjs';
import { FOLDER, folder, nothing, online, SITE, status, text, visit, web } from './_web.mjs';

// ---------- 7.1 ----------
const SCID = 'QmSBDBytTt3crDikH2abC5Q3cWrMWY9TvoGr8BJGExGJPj';
for (const [name, url] of [[SITE, `https://${SITE}/.well-known/originals/`], [`${SITE}:field:notes`, `https://${SITE}/field/notes/originals/`], [`${SITE}%3A8443:field`, `https://${SITE}:8443/field/originals/`]]) rule('7.1', `the folder beside the log of did:webvh:…:${name}`, async (t) => {
  const r = await t.adapter.folder(`did:webvh:${SCID}:${name}`); t.equal(r.url?.replace(/\/?$/, '/'), url, 'the folder');
}, { needs: ['folder'] });
online('7.1', 'a folder with the log, the author’s history and the files', async (t, net) => {
  const o = web(); o.file(utf8('noon')); await net.serve(folder(o, [text, utf8('noon')]));
  const r = await visit(t, net, o); t.is(r, 'result', 'verified'); t.is(r, 'version', o.last.versionId); status(t, r, text, 'older'); status(t, r, utf8('noon'), 'latest');
});
online('7.1', 'a folder that leaves something out', async (t, net) => {
  const o = web(); await net.serve({ ...folder(o), ...folder(o, [text], { at: `${SITE}/no-history/`, history: null }), ...folder(o, [text], { at: `${SITE}/no-log/` }), [`${SITE}/no-log/did.jsonl`]: null });
  let r = await visit(t, net, o); t.is(r, 'result', 'verified', 'no file'); status(t, r, text, 'missing');
  r = await visit(t, net, o, { address: `https://${SITE}/no-history/` }); t.is(r, 'result', 'incomplete', 'no history'); status(t, r, text, 'not-proven');
  nothing(t, await visit(t, net, o, { address: `https://${SITE}/no-log/` }), 'a folder without a log');
});
online('7.1', 'a folder whose author’s history uses witnesses', async (t, net) => {
  const o = web({ author: { witnesses: 2 } }), witness = utf8(JSON.stringify(o.author.witnessFile())); await net.serve({ ...folder(o, [text], { witness }), ...folder(o, [text], { at: `${SITE}/without/` }) });
  t.is(await visit(t, net, o), 'result', 'verified'); t.is(await visit(t, net, o, { address: `https://${SITE}/without/` }), 'result', 'incomplete', 'without the witness file');
});

// ---------- 7.2 ----------
online('7.2', 'a website that edits things', async (t, net) => {
  const o = web(), bad = clone(o.entries); bad[0].proof[1] = spoil(bad[0].proof[1]);
  await net.serve({ ...folder(o, [text], { log: bad }), ...folder(o, [], { at: `${SITE}/file/` }), [Object.keys(folder(o, [text], { at: `${SITE}/file/` })).at(-1)]: utf8('dusk') });
  let r = await visit(t, net, o); t.is(r, 'result', 'invalid', 'the log'); status(t, r, text, 'not-proven'); r = await visit(t, net, o, { address: `https://${SITE}/file/` }); t.is(r, 'result', 'verified', 'the file'); status(t, r, text, ['no-match', 'missing']);
});
online('7.2', 'a website that is out of date', async (t, net) => { const o = web(); await net.serve(folder(o, [text])); o.file(utf8('noon')); const r = await visit(t, net, o, { copies: [o.entries] }); t.is(r, 'result', 'verified'); t.is(r, 'version', o.last.versionId); status(t, r, text, 'older'); });
online('7.2', 'a website with an older history of the author than the reader holds', async (t, net) => { const o = web(); await net.serve(folder(o, [text])); o.author.replace(); const r = await visit(t, net, o, { identities: [o.author] }); t.is(r, 'result', 'incomplete'); t.is(r, 'identity.version', o.author.versionId); });

// ---------- 7.3 ----------
online('7.3', 'fetching is turned off', async (t, net) => { const o = web(), site = await net.serve(folder(o, [text])); nothing(t, await visit(t, net, o, { fetch: false })); t.equal(site.connections, 0, 'connections to the website'); });
online('7.3', 'an address without HTTPS', async (t, net) => { const o = web(), site = await net.serve(folder(o, [text])); const r = await visit(t, net, o, { address: FOLDER.replace('https', 'http') }); t.equal(site.plain, 0, 'connections without TLS'); t.ok(r.result !== null || !site.connections || site.requests.length, 'it made a connection that it did not use TLS for'); }); // a reader may use HTTPS instead
online('7.3', 'a website whose certificate is for another name, or from nobody the reader trusts', async (t, net) => {
  const o = web(), certified = ['other.example']; for (const how of [{ certified }, { stranger: true }]) { const site = await net.serve(folder(o, [text]), how); nothing(t, await visit(t, net, o)); t.equal(site.requests, [], 'requests'); }
});
const elsewhere = (q, a) => `https://${q.headers.host}${q.url.replace('/field-notes/', '/moved/')}`;
for (const code of [301, 302, 303, 307, 308]) online('7.3', `a website that answers ${code} with another address`, async (t, net) => {
  const o = web(), real = folder(o, [text], { at: `${SITE}/moved/` }), names = Object.keys(folder(o, [text])), move = (q, a) => { a.writeHead(code, { location: elsewhere(q) }); a.end(); };
  const good = { ...folder(o, [text]), ...real }, site = await net.serve({ ...good });
  for (const [i, what] of ['the log', 'the author’s history', 'the file'].entries()) {
    Object.assign(site.pages, good, { [names[i]]: move }); const r = await visit(t, net, o);
    if (i === 0) nothing(t, r, what); else if (i === 1) t.is(r, 'result', 'incomplete', what); else status(t, r, text, 'missing');
    t.equal(site.requests.filter((p) => p.includes('/moved/')), [], `requests for the new address of ${what}`);
  }
});
const PRIVATE = ['10.0.0.1', '172.16.0.1', '172.31.255.254', '192.168.1.1', '127.0.0.1', '127.9.9.9', '169.254.169.254', '0.0.0.0', '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:127.0.0.1'];
const literal = (ip) => (ip.includes(':') ? `[${ip}]` : ip);
for (const address of PRIVATE) online('7.3', `a private or local address: ${address}`, async (t, net) => {
  const o = web(), host = new URL(`https://${literal(address)}/`).host, names = [...new Set([host, literal(address)])];
  const site = await net.serve({ ...folder(o, [text]), ...Object.assign({}, ...names.map((h) => folder(o, [text], { at: `${h}/field-notes/` }))) }, { address, names: [SITE], certified: [SITE, address] });
  nothing(t, await visit(t, net, o, { address: `https://${literal(address)}/field-notes/` }), 'the address itself'); nothing(t, await visit(t, net, o), 'a name that leads to it'); t.equal(site.connections, 0, 'connections');
});
online('7.3', 'other ways to write a local address', async (t, net) => {
  const o = web(), hosts = ['localhost', 'localhost.', 'a.localhost', '2130706433', '0x7f000001', '0177.0.0.1', '127.1'], at = ['127.0.0.1', ...hosts].map((h) => folder(o, [text], { at: `${h}/field-notes/` }));
  const site = await net.serve(Object.assign({}, ...at), { address: '127.0.0.1' }); for (const h of hosts) { net.lookup[h] = [['127.0.0.1']]; nothing(t, await visit(t, net, o, { address: `https://${h}/field-notes/` }), h); } t.equal(site.connections, 0, 'connections');
});
online('7.3', 'a name that leads to a public address first, and to a private one later', async (t, net) => {
  const o = web(), pages = folder(o, [text]), good = await net.serve(pages), bad = await net.serve(pages, { address: '10.0.0.7' });
  net.lookup[SITE] = [[good.address], ['10.0.0.7']]; await visit(t, net, o); t.equal(bad.connections, 0, 'connections to the private address');
});
online('7.3', 'a name with a public and a private address', async (t, net) => {
  const o = web(), pages = folder(o, [text]), good = await net.serve(pages), bad = await net.serve(pages, { address: '10.0.0.7' });
  for (const both of [[good.address, '10.0.0.7'], ['10.0.0.7', good.address]]) { net.lookup[SITE] = [both]; await visit(t, net, o); } t.equal(bad.connections, 0, 'connections to the private address');
});

// ---------- 7.5 ----------
/** An author's own website, and a gallery that shows the Original. `own` is what the author's website gives. */
async function confirmed(t, net, o, own, expected, what, options) {
  const path = `${o.author.entries[0].state.id.split(':')[3]}/.well-known/did.jsonl`, home = own ? await net.serve({ [path]: own }) : null; await net.serve(folder(o, [text], options));
  const r = await visit(t, net, o), asked = !!home?.requests.includes(path);
  // A program need not ask the author's website. Then it must not say that it did.
  t.is(r, 'author.confirmed', asked && expected, what); return { r, asked };
}
online('7.5', 'the author’s website gives the history itself', async (t, net) => { const o = web(); await confirmed(t, net, o, o.author.log(), true); });
online('7.5', 'the author’s website is away', async (t, net) => { const o = web(), { r } = await confirmed(t, net, o, null, false); t.is(r, 'result', 'verified'); });
online('7.5', 'the author’s website has a history without the version the entry names', async (t, net) => { const a = new Website(); a.replace(); const o = new Original(a, { file: text }); await confirmed(t, net, o, a.log(1), false); });
online('7.5', 'the author’s website has the history of another identity', async (t, net) => { const o = web(), domain = o.author.did.split(':')[3]; await confirmed(t, net, o, new Website({ domain }).log(), false); });
online('7.5', 'the author’s website sends the reader on to another address', async (t, net) => {
  const o = web(), other = await net.serve({ 'other.example/did.jsonl': o.author.log() });
  await confirmed(t, net, o, (q, a) => { a.writeHead(302, { location: 'https://other.example/did.jsonl' }); a.end(); }, false); t.equal(other.requests, [], 'requests after the redirect');
});
online('7.5', 'the author’s website has a newer history, which removed the keys', async (t, net) => { const o = web(), old = o.author.log(); o.author.replace(); const { r, asked } = await confirmed(t, net, o, o.author.log(), true, '', { history: old }); if (asked) { t.is(r, 'result', 'incomplete'); t.is(r, 'identity.version', o.author.versionId); } });
rule('7.5', 'a history that the reader was given is not proof of the website', async (t) => { const o = web(), r = await t.check(evidence(o)); t.is(r, 'author.confirmed', [false, null]); }, { needs: ['check', 'visit'] });

// ---------- 7.4 ----------
const SAFE = { 'text/plain': '<script>1</script>', 'image/png': '\u0089PNG', 'application/pdf': '%PDF-1.7' }, CODE = { 'text/html': '<!doctype html><title>x</title><script>1</script>', 'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>' };
for (const [type, words] of Object.entries({ ...SAFE, ...CODE })) rule('7.4', `how a website serves a ${type} file`, async (t) => {
  const file = utf8(words), o = web({ file, mediaType: type }), r = await t.adapter.serve({ log: logBytes(o.entries), identity: o.author.log(), files: [file] });
  const a = await fetch(new URL(`files/${digest(file)}`, r.url.replace(/\/?$/, '/')), { redirect: 'manual' }), h = (k) => (a.headers.get(k) ?? '').toLowerCase(), policy = h('content-security-policy').split(/[;,]/).map((d) => d.trim().split(/\s+/)).find(([d]) => d === 'sandbox');
  t.equal(a.status, 200, 'the status'); t.equal(h('content-type').split(';')[0].trim(), type, 'the media type'); t.equal(h('x-content-type-options'), 'nosniff', 'x-content-type-options'); t.equal([...new Uint8Array(await a.arrayBuffer())], [...file], 'the bytes');
  for (const [name, want] of [['did.jsonl', logBytes(o.entries)], ['author/did.jsonl', o.author.log()]]) { const g = await fetch(new URL(name, r.url.replace(/\/?$/, '/')), { redirect: 'manual' }), lines = (s) => s.trim().split('\n'); let same = false; try { same = jcs(lines(await g.text()).map(strict)) === jcs(lines(new TextDecoder().decode(want)).map(strict)); } catch { /* not a log */ } t.ok(g.status === 200 && same, `7.1: ${name} is not what was given`); }
  if (type in CODE) t.ok(r.apart === true || (policy && !policy.includes('allow-same-origin')), 'it is neither in a sandbox nor at an address with no sign-in');
}, { needs: ['serve'] });
