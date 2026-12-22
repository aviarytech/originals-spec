// The version limit of a signer DID (P14.13).
import { row, evidence, webvh, World, clone } from './_kit.mjs';

const versions = (n) => { const a = webvh(); while (a.entries.length < n) a.append(clone(a.head.state)); return a; };
row('T14-072', 'signer histories of 1,000 and 1,001 versions', async (t) => {
  const a = versions(1000); const w = new World(a); w.rename('x');
  const at = await t.report(evidence(w)); t.verified(at, '1,000 versions'); t.axes(at, { history: 'valid', identity: 'complete' }, '1,000 versions');
  a.append(clone(a.head.state));
  const over = await t.report(evidence(w)); t.axes(over, { history: 'limit-exceeded' }, '1,001 versions');
});
row('T14-105', 'a signer version beyond the limit', async (t) => {
  const a = versions(1000); const w = new World(a); a.append(clone(a.head.state));
  const beyond = w.rename('x');
  const r = await t.report(evidence(w));
  t.axes(r, { history: 'limit-exceeded' }); t.ok(t.label(r, beyond)?.status !== 'accepted', 'an entry naming version 1,001 was accepted');
});
