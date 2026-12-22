// A shared host's saves (P6.7, P7.20, P14.11, section 14 “Shared-host saves”).
import { row, start, webvh, grant, jcs, digest, utf8, evidence, clone } from './_kit.mjs';
import { bytesOf, jsonOf } from '../lib/vectors.mjs';

const h = (id, title, run, needs = ['host']) => row(id, title, run, { needs });
const known = (...signers) => signers.map((s) => ({ did: s.did, log: s.log() }));
const save = (host, w, entry, signers = []) => host.submit({ original: w.did, entry: `${jcs(entry)}\n`, resources: [...w.resources].filter(([d]) => entry.state.asset.resource.digest === d).map(([d, bytes]) => ({ digest: d, bytes })), identities: known(...signers) });
const headOf = async (host, w) => { const log = await host.log(w.did); const text = typeof log === 'string' ? log : new TextDecoder().decode(log ?? new Uint8Array()); return text.trim() ? JSON.parse(text.trim().split('\n').at(-1)).versionId : null; };
/** A host holding `w`'s entries, all accepted. */
async function hosting(t, w, signers) {
  const host = await t.adapter.host();
  for (const e of w.entries) { const r = await save(host, w, e, signers); if (!t.equal(r.result, 'accepted', `entry ${e.versionId.split('-')[0]} (${r.rule ?? ''} ${r.reason ?? ''})`)) break; }
  return host;
}
const rejected = async (t, what, host, w, r, { rule, reason } = {}) => {
  const head = w.entries.at(-1).versionId;
  t.equal(r.result, 'rejected', what); t.ok(!!r.rule && !!r.reason, `${what}: no rule and reason`);
  if (rule) t.equal(r.rule, rule, `${what}: rule`); if (reason) t.equal(r.reason, reason, `${what}: reason`);
  t.equal(await headOf(host, w), head, `${what}: head`);
};

h('T6-010', 'two submissions with one parent, at once', async (t) => {
  const { author, world: w } = start(); const host = await hosting(t, w, [author]);
  const [a, b] = [w.rename('a', { push: false }), w.rename('b', { push: false })];
  const rs = await Promise.all([save(host, w, a), save(host, w, b)]);
  t.equal(rs.map((r) => r.result).sort(), ['accepted', 'stale-parent'], 'the two answers');
  const won = rs[0].result === 'accepted' ? a : b; t.equal(rs.find((r) => r.result === 'stale-parent')?.head, won.versionId, 'the head the refusal returns');
  t.equal(await headOf(host, w), won.versionId, 'head');
});
h('T6-011', 'a reconciled candidate', async (t) => {
  const { author, world: w } = start(); const host = await hosting(t, w, [author]);
  const mine = w.rename('mine', { push: false }); const theirs = w.rename('theirs'); await save(host, w, theirs);
  t.equal(await save(host, w, mine), { result: 'stale-parent', head: theirs.versionId }, 'the stale candidate');
  const again = w.rename('mine'); const r = await save(host, w, again);
  t.equal(r.result, 'accepted', 'the reconciled candidate'); t.equal(r.head, again.versionId, 'head');
});
h('T6-013', 'a retry after a lost answer', async (t) => {
  const { author, world: w } = start(); const host = await hosting(t, w, [author]); const e = w.head;
  t.equal(await save(host, w, e), { result: 'already-accepted', checkpoint: e.versionId, head: e.versionId }, 'straight away');
  const later = w.rename('later'); await save(host, w, later);
  t.equal(await save(host, w, e), { result: 'already-accepted', checkpoint: e.versionId, head: later.versionId }, 'after the head has moved');
  const log = await host.log(w.did); t.equal((typeof log === 'string' ? log : new TextDecoder().decode(log)).trim().split('\n').length, w.entries.length, 'entries held');
});
h('T6-029', 'a proof that does not verify', async (t) => {
  const { author, world: w } = start(); const host = await hosting(t, w, [author]); const other = webvh();
  await rejected(t, 'another key’s proof', host, w, await save(host, w, w.rename('x', { signWith: other.key, push: false })));
  const ok = w.rename('x', { push: false }); const e = clone(ok); e.state.asset.name = 'changed after signing';
  t.ok((await save(host, w, e)).result !== 'accepted', 'an entry changed after signing was accepted'); t.equal(await headOf(host, w), w.head.versionId, 'head');
});
row('T6-030', 'the four answers over HTTP', async (t) => {
  const { author, world: w } = start(); const host = await t.adapter.httpHost();
  const status = async (what, entry, expected, result) => { const r = await save(host, w, entry, [author]); t.equal(r.status, expected, `${what}: status`); t.equal(r.result, result, what); };
  await status('genesis', w.entries[0], 201, 'accepted'); await status('the next entry', w.entries[1], 201, 'accepted'); await status('a retry', w.entries[1], 200, 'already-accepted');
  await status('a stale parent', w.rename('x', { parent: w.entries[0], push: false }), 409, 'stale-parent');
  await status('a bad proof', w.rename('x', { signWith: webvh().key, push: false }), 422, 'rejected');
}, { needs: 'httpHost' });

h('T6-031', 'a candidate signed by a key since retired, then a reconciled one', async (t) => {
  const { author, world: w } = start(); const host = await hosting(t, w, [author]); const before = w.head;
  const old = w.rename('signed by the old key', { push: false }); author.replaceKey();
  await rejected(t, 'the retired key', host, w, await save(host, w, old, [author]), { rule: 'P6.7', reason: 'key-removed-since' });
  t.equal((await save(host, w, before)).result, 'already-accepted', 'an accepted entry sent again');
  const next = w.rename('signed by the current key'); t.equal((await save(host, w, next, [author])).result, 'accepted', 'the reconciled candidate');
});
const reopened = async (t, w, host, submit, reason) => {
  await rejected(t, 'the first submission', host, w, await submit.first(host), { rule: 'P6.7', reason });
  const again = await host.reopen(); // from what was stored, as after a crash
  await rejected(t, 'after a restart, another entry with only the older log', again, w, await submit.second(again), { rule: 'P6.7', reason });
  await rejected(t, 'after a restart, the first entry with only the older log', again, w, await submit.replay(again), { rule: 'P6.7', reason });
};
h('T6-033', 'a refusal still holds after a restart', async (t) => {
  if (!t.ok(typeof (await t.adapter.host()).reopen === 'function', 'the host cannot be reopened from storage')) return;
  {
    const { author, world: w } = start(); const host = await hosting(t, w, [author]); const older = known(author);
    const [a, b] = [w.rename('a', { push: false }), w.rename('b', { push: false })]; author.replaceKey();
    const with_ = (e, ids) => (x) => x.submit({ original: w.did, entry: `${jcs(e)}\n`, resources: [], identities: ids });
    await reopened(t, w, host, { first: with_(a, known(author)), second: with_(b, older), replay: with_(a, older) }, 'key-removed-since');
  }
  {
    const { author, world: w } = start(); const editor = webvh(); w.entry((s) => { s.asset.editors = [grant(editor, { name: true })]; });
    const host = await hosting(t, w, [author, editor]); const older = known(author, editor);
    const [a, b] = [w.rename('a', { by: editor, editor: true, push: false }), w.rename('b', { by: editor, editor: true, push: false })]; author.deactivate();
    const with_ = (e, ids) => (x) => x.submit({ original: w.did, entry: `${jcs(e)}\n`, resources: [], identities: ids });
    await reopened(t, w, host, { first: with_(a, known(author, editor)), second: with_(b, older), replay: with_(a, older) }, 'did-deactivated-since');
  }
});
h('T6-031', 'a supplied log never replaces a newer one the host holds', async (t) => {
  const { author, world: w } = start(); const older = known(author), ref = author.ref(), key = author.key; const host = await hosting(t, w, [author]);
  author.replaceKey(); await save(host, w, w.rename('new key'), [author]);
  const stale = w.rename('old key again', { ref, signWith: key, push: false });
  await rejected(t, 'an entry with the older log', host, w, await host.submit({ original: w.did, entry: `${jcs(stale)}\n`, resources: [], identities: older }), { rule: 'P6.7', reason: 'key-removed-since' });
});
/** An entry whose key was removed after the host took it, so it is neither current-key nor endorsed. */
const unendorsed = async (t) => {
  const { author, world: w } = start({ edit: false }); const editor = webvh();
  w.entry((s) => { s.asset.editors = [grant(editor, { name: true })]; });
  const host = await hosting(t, w, [author, editor]); author.replaceKey(); return { author, editor, w, host };
};
h('T7-052', 'an editor entry on an entry that is not endorsed', async (t) => {
  const { author, editor, w, host } = await unendorsed(t);
  await rejected(t, 'the editor entry', host, w, await save(host, w, w.rename('by the editor', { by: editor, editor: true, push: false }), [author, editor]));
});
h('T7-053', 'a current-key author entry on such an entry', async (t) => {
  const { author, editor, w, host } = await unendorsed(t);
  t.equal((await save(host, w, w.rename('by the author'), [author, editor])).result, 'accepted', 'the author entry');
  t.equal((await save(host, w, w.rename('by the editor', { by: editor, editor: true }), [author, editor])).result, 'accepted', 'an editor entry after it');
});
h('T14-079', 'the published exchanges', async (t) => {
  const { initialHead, exchanges } = jsonOf('hosted/exchanges.json'); const original = exchanges[0].request.original;
  const lines = new TextDecoder().decode(bytesOf('local/asset/did.jsonl')).split('\n').filter(Boolean); const author = JSON.parse(lines[0]).state.author.did;
  const host = await t.adapter.host();
  for (const l of lines) await host.submit({ original, entry: `${l}\n`, resources: ['v1', 'v2'].map((v) => bytesOf(`local/resources/${v}.md`)).filter((b) => l.includes(digest(b))).map((bytes) => ({ digest: digest(bytes), bytes })), identities: [{ did: author, log: new TextDecoder().decode(bytesOf('local/author/did.jsonl')) }] });
  t.equal(await headOf(host, { did: original }), initialHead, 'the head before the exchanges');
  for (const [i, x] of exchanges.entries()) t.equal(await host.submit(x.request), x.response, `exchange ${i + 1}`);
});

row('T9-026', 'the headers of active content', async (t) => {
  for (const m of ['image/svg+xml', 'text/html', 'application/xhtml+xml', 'IMAGE/SVG+XML']) {
    const hs = Object.fromEntries(Object.entries(await t.adapter.resourceHeaders(m)).map(([k, v]) => [k.toLowerCase(), v])); const csp = hs['content-security-policy'] ?? '';
    t.equal(hs['x-content-type-options'], 'nosniff', `${m}: sniffing`); t.equal(hs['content-type'], m, `${m}: media type`);
    t.ok(/(^|;)\s*sandbox/.test(csp) && !/allow-scripts/.test(csp) || /(script-src|default-src) 'none'/.test(csp), `${m}: scripts can run (${csp || 'no policy'})`);
  }
  const plain = Object.fromEntries(Object.entries(await t.adapter.resourceHeaders('image/png')).map(([k, v]) => [k.toLowerCase(), v])); t.equal(plain['x-content-type-options'], 'nosniff', 'image/png: sniffing');
}, { needs: 'resourceHeaders' });
row('T14-063', 'the files served under an alias', async (t) => {
  const layout = jsonOf('hosted/layout.json'); const served = 'hosted/served/';
  const log = bytesOf(`${served}originals/asset/did.jsonl`); const entries = new TextDecoder().decode(log).trim().split('\n').map((l) => JSON.parse(l));
  const versions = [...new Map(entries.map((e) => [e.state.asset.resource.digest, e.state.asset.resource])).values()];
  const made = await t.adapter.hosted({
    alias: layout.alias, aliasLog: bytesOf(`${served}did.jsonl`), original: entries[0].state.id, log, entries,
    signers: [{ did: entries[0].state.author.did, log: bytesOf('local/author/did.jsonl') }], resources: Object.fromEntries(versions.map((v) => [v.digest, bytesOf(`${served}originals/resources/${v.digest}`)])), versions,
  });
  t.equal(made.aliasLog, layout.aliasLog, 'where the alias log is'); t.equal(made.root, layout.bundleRoot, 'where the bundle is'); t.equal(made.resources, layout.resources, 'resource addresses and headers');
  const want = ['did.jsonl', 'originals/originals-bundle.json', 'originals/asset/did.jsonl', ...versions.map((v) => `originals/resources/${v.digest}`)];
  for (const name of want) t.ok(made.files[name] && digest(made.files[name]) === digest(bytesOf(served + name)), `${name} is ${made.files[name] ? 'different' : 'not served'}`);
}, { needs: 'hosted' });
row('T14-064', 'a resource served with another media type', async (t) => {
  const { world: w } = start({ edit: false }); const bytes = utf8('version 1');
  const got = await t.adapter.fetch(`https://host.example/originals/resources/${digest(bytes)}`, 'resource', { resolve: async () => ['93.184.216.34'], transport: async () => ({ status: 200, headers: { 'content-type': 'text/html' }, body: (async function* () { yield bytes; })() }) });
  t.ok(got.bytes && digest(got.bytes) === digest(bytes), 'the bytes were not fetched');
  const e = evidence(w, { resources: [] }); e.inputs.push({ kind: 'resource', source: 'host', digest: digest(bytes), bytes: got.bytes ?? bytes });
  const r = await t.report(e); t.verified(r); t.axes(r, { availability: 'complete' });
  t.ok(!JSON.stringify(r).includes('text/html'), 'the served type is in the report'); t.equal((await t.adapter.derive(w.head)).service?.[0]?.serviceEndpoint?.mediaType, 'text/plain', 'the media type used');
}, { needs: ['fetch', 'verify', 'derive'] });
