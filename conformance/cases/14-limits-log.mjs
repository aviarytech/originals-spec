// The entry limit of an asset log (P7.7, P14.13). One 10,001-entry log serves both rows.
import { row, start, evidence } from './_kit.mjs';

let made; // signing 10,001 entries takes a while, so both rows share one log
const long = () => (made ??= (() => { const { author, world } = start({ edit: false }); while (world.entries.length < 10_001) world.rename(`n${world.entries.length}`); return { author, world }; })());
row('T14-071', 'logs of 10,000 and 10,001 entries', async (t) => {
  const { world: w } = long();
  const at = await t.report(evidence(w, { logs: [w.entries.slice(0, 10_000)] }));
  t.verified(at, '10,000 entries'); t.axes(at, { history: 'valid' }, '10,000 entries'); t.equal(at.checkpoint, w.entries[9_999].versionId, '10,000 entries: checkpoint');
});
row('T7-010', 'an asset log past the limit', async (t) => {
  const { world: w } = long(); const r = await t.report(evidence(w));
  t.axes(r, { history: 'limit-exceeded' }, '10,001 entries'); t.equal(r.checkpoint, w.entries[9_999].versionId, '10,001 entries: checkpoint is the last valid prefix'); t.ok(r.axes?.state !== 'current', 'state is current');
}, { also: ['T14-071'] });
