// T6-031: ordinary draft, key rotation, and explicit reconciliation with the
// new key. The report checker verifies each candidate from its signed bytes and
// signer history. This evaluates the reference admission rule, not the SDK's
// persistence, HTTP transport, or retry UI.
import { hybrid, key, next, pqKey } from './lib.mjs';
import { defaultCheck, offChainReport } from './report-lib.mjs';
import { eq, ok } from './verify-lib.mjs';

export async function checkHostedRetiredKey({ evidenceSet, log, signerLog, resources }) {
  const head = log.at(-1);
  const author = head.state.author;
  const oldKey = key('relative-ids-rotated author key-1');
  const newKey = key('relative-ids-rotated author key-2');
  const oldPq = pqKey('relative-ids-rotated author pq-1');
  const newPq = pqKey('relative-ids-rotated author pq-2');
  const currentRef = { did: author.did, verificationMethod: `${author.did}#key-2`, versionId: signerLog.at(-1).versionId };
  const intended = { ...head.state.asset, name: 'Field notes, revised' };
  const make = (ref, ed, pq, pqVm, versionTime) => next(head, {
    versionTime, parameters: {},
    state: { ...head.state, author: ref, operation: 'update', asset: intended, transitions: [] },
  }, hybrid(ed, pq, ref, pqVm));
  const draft = make(author, oldKey, oldPq, `${author.did}#pq-1`, '2026-01-02T12:00:00Z');
  const reconciled = make(currentRef, newKey, newPq, `${author.did}#pq-2`, '2026-01-04T12:00:00Z');
  const classify = (candidate, authorLog) => offChainReport({
    evidenceSet, log: [...log, candidate], authorLog, resources,
  });
  const beforeRotation = await classify(draft, signerLog.slice(0, 1));
  const heldRotation = await classify(draft, signerLog);
  const afterReconcile = await classify(reconciled, signerLog);
  const historicalOnly = (r) => r.axes.outcome === 'verified'
    && ['key-removed-since', 'did-deactivated-since'].includes(r.entries.at(-1)?.authority);
  ok(defaultCheck(beforeRotation) && beforeRotation.entries.at(-1).authority === 'current-key',
    'hosted retired-key fixture: ordinary draft verifies while key is current (T6-031)');
  ok(historicalOnly(heldRotation) && !defaultCheck(heldRotation)
    && heldRotation.entries.at(-1).authority === 'key-removed-since',
    'hosted retired-key fixture: held rotation makes the candidate historically authorized only, so P6.7 refuses it (T6-031)');
  ok(defaultCheck(afterReconcile) && !historicalOnly(afterReconcile)
    && afterReconcile.entries.at(-1).authority === 'current-key'
    && afterReconcile.entries[0].endorsed && draft.versionId !== reconciled.versionId,
    'hosted retired-key fixture: new current-key candidate extends the unchanged head and endorses it (T6-031)');
  eq(reconciled.state.asset, draft.state.asset, 'hosted retired-key fixture: reconciliation preserves intended content (T6-031)');
}
