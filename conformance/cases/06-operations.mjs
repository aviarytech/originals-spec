// Section 6: lifecycle, forks and supersedes, off Bitcoin.
import { row, start, refuses, accepts, evidence, webvh, grant, clone, anchored, btcoDid, freshSat, proof } from './_kit.mjs';

row('T6-004', 'an update after deactivation', async (t) => {
  const { world: w } = start(); const d = w.deactivate(); const e = w.rename('x');
  const r = await t.report(evidence(w));
  t.rejected(r, e, { rules: 'P6.5' });
  t.status(r, d, 'accepted', 'the deactivation');
});
/** Two author edits of the same head. Returns the world and both branch logs. */
const fork = (w, a = {}, b = {}) => {
  const base = [...w.entries]; const head = w.head;
  const x = w.rename('branch a', { parent: head, push: false, ...a }); const y = w.rename('branch b', { parent: head, push: false, ...b });
  return { x, y, logs: [[...base, x], [...base, y]], head };
};
const conflicted = async (t, what, w, f, histories) => {
  const r = await t.report(evidence(w, { logs: f.logs, histories }));
  t.axes(r, { state: 'conflict', history: 'valid' }, what);
  t.equal(r.checkpoint, f.head.versionId, `${what}: checkpoint is the fork point`);
  for (const e of f.logs.flat().slice(-1)) t.ok(t.label(r, e), `${what}: a branch is not reported`);
  return r;
};
row('T6-005', 'two valid branches', async (t) => { const { world: w, author } = start(); const f = fork(w); const r = await conflicted(t, 'fork', w, f, [author]); t.ok(t.label(r, f.x) && t.label(r, f.y), 'every branch is reported'); });
row('T6-006', 'status and the deactivated parameter disagree', async (t) => {
  await refuses(t, 'status only', (w) => w.entry((s) => { s.operation = 'deactivate'; s.asset.status = 'deactivated'; }), { rules: ['P6.5', 'P14.1', 'P14.4'] });
  await refuses(t, 'parameter only', (w) => w.entry((s) => { s.operation = 'deactivate'; }, { parameters: { deactivated: true } }), { rules: ['P6.5', 'P14.1', 'P14.4'] });
  await accepts(t, 'both', (w) => w.deactivate(), { axes: { lifecycle: 'deactivated' } });
});
row('T6-007', 'a deactivation on the branch that was not anchored', async (t) => {
  const a = anchored(); const [g, anchor] = a.world.entries;
  const d = a.world.deactivate({ parent: g, push: false });
  const r = await t.report(a.chain.evidence(a.world, { logs: [[g, d]] }));
  t.axes(r, { bitcoin: 'anchored', state: 'current', lifecycle: 'active', outcome: 'verified' });
  t.equal(r.checkpoint, anchor.versionId, 'checkpoint'); t.status(r, d, 'ignored', 'the deactivation');
});
row('T6-008', 'an entry that descends from a deactivation', async (t) => {
  await refuses(t, 'a second deactivation', (w) => { w.deactivate(); return w.deactivate(); }, { rules: 'P6.5' });
});
row('T6-009', 'a deactivation inscribed after an anchor whose entry names a preview', async (t) => {
  const { descriptor, utf8, digest } = await import('./_kit.mjs');
  const bytes = utf8('preview text'); const preview = descriptor(bytes);
  for (const [what, change] of [['carrying the preview', () => {}], ['with no body', (s) => { delete s.asset.preview; s.asset.body = 'none'; }], ['with the full version', (s) => { delete s.asset.preview; s.asset.body = 'full'; }]]) {
    const a = anchored({ body: 'preview', preview, before: (w) => w.resources.set(digest(bytes), bytes) });
    const d = a.world.entry((s) => { s.operation = 'deactivate'; s.asset.status = 'deactivated'; change(s); }, { parameters: { deactivated: true } });
    a.chain.publish(a.world, a.sat, [d]);
    const r = await t.report(a.chain.evidence(a.world));
    t.status(r, d, 'accepted', what); t.axes(r, { lifecycle: 'deactivated', state: 'current', outcome: 'verified' }, what);
  }
});
row('T6-012', 'an entry changed or re-signed by a host', async (t) => {
  await refuses(t, 'changed', (w) => { const e = w.rename('x'); e.state.asset.name = 'host text'; return e; });
  await refuses(t, 're-signed', (w, a) => { const h = webvh(); return { entry: w.rename('x', { signWith: h.key }), signers: [h] }; }, { identity: true });
});
row('T6-014', 'a refused candidate published elsewhere', async (t) => {
  const { world: w, author } = start(); await conflicted(t, 'unanchored', w, fork(w), [author]);
  const a = anchored(); const [g] = a.world.entries; const other = a.world.rename('refused', { parent: g, push: false });
  const r = await t.report(a.chain.evidence(a.world, { logs: [[g, other]] }));
  t.status(r, other, 'ignored', 'after anchoring'); t.axes(r, { state: 'current', outcome: 'verified' }, 'after anchoring');
});
row('T6-015', 'a longer branch, or one with more signers, does not win', async (t) => {
  const { world: w, author } = start(); const e = webvh(); w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; });
  const base = [...w.entries]; const head = w.head;
  const short = w.rename('short', { parent: head, push: false });
  const l1 = w.rename('long 1', { parent: head, push: false, by: e, editor: true }); const l2 = w.rename('long 2', { parent: l1, push: false }); const l3 = w.rename('long 3', { parent: l2, push: false });
  const r = await t.report(evidence(w, { logs: [[...base, short], [...base, l1, l2, l3]], histories: [author, e] }));
  t.axes(r, { state: 'conflict' }); t.equal(r.checkpoint, head.versionId, 'checkpoint');
});
row('T6-016', 'content brought over from another branch', async (t) => {
  const { world: w, author } = start(); const f = fork(w);
  const merged = w.rename('branch b', { parent: f.x, push: false }); f.logs[0].push(merged);
  const r = await conflicted(t, 'after copying', w, f, [author]);
  t.ok(['accepted', 'conflicting'].includes(t.label(r, merged)?.status), `the copying entry is ${t.label(r, merged)?.status}`);
});
row('T6-017', 'a competing branch turns up later', async (t) => {
  const { world: w, author } = start(); const f = fork(w);
  t.verified(await t.report(evidence(w, { logs: [f.logs[0]] })), 'one branch');
  await conflicted(t, 'both branches', w, f, [author]);
});
/** An editor-only branch and an author entry beside it that may supersede it. */
const contest = (w, { supersedes = (e1) => [e1.versionId], editorEntries = 1, author: options = {} } = {}) => {
  const e = webvh(); w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; });
  const base = [...w.entries]; const head = w.head; const branch = [];
  for (let i = 0; i < editorEntries; i++) branch.push(w.rename(`editor ${i}`, { parent: branch.at(-1) ?? head, push: false, by: e, editor: true }));
  const settle = w.entry((s) => { s.asset.name = 'author'; const list = supersedes(branch[0], branch, base); if (list) s.supersedes = list; }, { parent: head, push: false, ...options });
  return { editor: e, base, head, branch, settle, logs: [[...base, ...branch], [...base, settle]] };
};
row('T6-018', 'an author entry supersedes an editor-only branch', async (t) => {
  const { world: w, author } = start(); const c = contest(w, { editorEntries: 2 });
  const r = await t.report(evidence(w, { logs: c.logs, histories: [author, c.editor] }));
  for (const e of c.branch) t.status(r, e, 'conflicting', 'the editor branch');
  t.status(r, c.settle, 'accepted', 'the author entry'); t.axes(r, { state: 'valid-as-of', outcome: 'verified' }); t.equal(r.checkpoint, c.settle.versionId, 'checkpoint');
});
row('T6-019', 'a superseded branch grows', async (t) => {
  const { world: w, author } = start(); const c = contest(w);
  const more = w.rename('later', { parent: c.branch[0], push: false, by: c.editor, editor: true }); c.logs[0].push(more);
  const r = await t.report(evidence(w, { logs: c.logs, histories: [author, c.editor] }));
  t.status(r, more, 'conflicting'); t.axes(r, { state: 'valid-as-of' }); t.equal(r.checkpoint, c.settle.versionId, 'checkpoint');
});
row('T6-020', 'supersedes a branch holding an author entry', async (t) => {
  const { world: w, author } = start(); const c = contest(w);
  c.logs[0].push(w.rename('author on that branch', { parent: c.branch[0], push: false }));
  const r = await t.report(evidence(w, { logs: c.logs, histories: [author, c.editor] })); t.axes(r, { state: 'conflict' });
});
row('T6-021', 'supersedes an ancestor, or an entry outside its reach', async (t) => {
  await refuses(t, 'its own parent', (w) => w.entry((s) => { s.asset.name = 'x'; s.supersedes = [w.head.versionId]; }), { rules: 'P6.9' });
  const { world: w, author } = start(); const c = contest(w, { editorEntries: 2, supersedes: (_, b) => [b[1].versionId] });
  const r = await t.report(evidence(w, { logs: c.logs, histories: [author, c.editor] }));
  t.rejected(r, c.settle, { rules: 'P6.9' }, 'an entry whose parent is not an ancestor');
});
row('T6-022', 'supersedes an entry that is not in the evidence', async (t) => {
  const { world: w, author } = start(); const c = contest(w);
  const r = await t.report(evidence(w, { logs: [c.logs[1]], histories: [author, c.editor] })); t.verified(r); t.status(r, c.settle, 'accepted');
});
row('T6-023', 'an editor entry with supersedes', async (t) => {
  await refuses(t, 'supersedes', (w) => { const e = webvh(); w.entry((s) => { s.asset.editors = [grant(e, { name: true })]; }); const other = start().world.head.versionId; return { entry: w.entry((s) => { s.asset.name = 'x'; s.supersedes = [other]; }, { by: e, editor: true }), signers: [e] }; }, { rules: ['P6.9', 'P14.4'] });
});
row('T6-024', 'a superseding entry whose key was removed', async (t) => {
  const { world: w, author } = start(); const c = contest(w); author.replaceKey();
  const r = await t.report(evidence(w, { logs: c.logs, histories: [author, c.editor] })); t.axes(r, { state: 'conflict' });
});
row('T6-025', 'a revoked editor forks again from before the branch', async (t) => {
  const { world: w, author } = start(); const c = contest(w);
  const revoke = w.entry((s) => { delete s.asset.editors; }, { parent: c.settle, push: false }); c.logs[1].push(revoke);
  const again = w.rename('again', { parent: c.head, push: false, by: c.editor, editor: true });
  const r = await t.report(evidence(w, { logs: [...c.logs, [...c.base, again]], histories: [author, c.editor] })); t.axes(r, { state: 'conflict' });
});
row('T6-027', 'a deactivation called an update', (t) => refuses(t, 'operation update', (w) => w.entry((s) => { s.asset.status = 'deactivated'; }, { parameters: { deactivated: true } }), { rules: ['P6.5', 'P14.4'] }));
row('T6-028', 'an update called a deactivation', (t) => refuses(t, 'operation deactivate', (w) => w.entry((s) => { s.operation = 'deactivate'; }), { rules: ['P6.5', 'P14.4'] }));
