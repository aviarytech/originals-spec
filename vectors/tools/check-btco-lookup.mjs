// T3-015/T3-016: a benign synthetic mainnet sat. Build evidence with fixed
// fixture keys; the normal checker independently verifies the OG publication.
// The BTCO leg is a fixture-scoped adapter for the pinned v0.2.0 method, not a
// production resolver or a claim that a live network was queried.
import { cbor, digest, envelope, genesis, hybrid, key, next, pqKey, utf8 } from './lib.mjs';
import { decodeCbor, eq, ok, parseLines } from './verify-lib.mjs';
import { computeReport } from '../regtest/report.mjs';
import { defaultCheck } from './report-lib.mjs';

export async function checkBtcoLookupCoexistence(authorHistory) {
  const network = 'mainnet';
  const sat = 1066296127976657;
  const did = `did:btco:${sat}`;
  const versionId = `${did}/0`;
  // Pinned v0.2.0 example, with the Multikey context from its normative text.
  const vm = { id: `${did}#0`, type: 'Multikey', controller: did,
    publicKeyMultibase: 'z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK' };
  const document = { '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'],
    id: did, verificationMethod: [vm], authentication: [vm.id], assertionMethod: [vm.id] };
  const didMetadata = cbor(document);

  const author = parseLines(authorHistory.bytes, 'BTCO lookup fixture author')[0];
  const authorRef = { did: author.state.id, verificationMethod: author.state.assertionMethod[0], pqVerificationMethod: author.state.assertionMethod[1], versionId: author.versionId };
  const sign = hybrid(key('author assertionMethod key-1'), pqKey('author assertionMethod pq-1'), authorRef);
  const body = utf8('BTCO coexistence fixture\n');
  const resource = { mediaType: 'text/plain', size: body.length, digest: digest(body) };
  const g = genesis({
    versionId: '{SCID}', versionTime: '2026-01-02T00:00:00Z',
    parameters: { method: 'og:1.0-draft.2', scid: '{SCID}', updateKeys: [] },
    state: { id: 'did:og:{SCID}', operation: 'create', author: authorRef,
      asset: { name: 'BTCO coexistence', status: 'active', network, resource, aliases: [] },
      transitions: [{ from: null, to: resource.digest }] },
  }, sign).entry;
  const anchoring = next(g, {
    versionTime: '2026-01-03T00:00:00Z', parameters: {},
    state: { ...g.state, operation: 'update', asset: { ...g.state.asset, aliases: [did], body: 'full' }, transitions: [] },
  }, sign);
  const ogMetadata = cbor({ entries: [g, anchoring] });
  const tip = { height: 900010, hash: 'a'.repeat(64) };
  const row = (x, height) => ({ id: `${x.repeat(64)}i0`, height, txIndex: 1, inscriptionIndex: 0, confirmations: tip.height - height + 1 });
  const satDid = { position: row('b', 900000), metadata: didMetadata };
  const original = { position: row('c', 900001), metadata: ogMetadata, metaprotocol: 'og' };
  const holder = { address: 'fixture-holder', outpoint: `${'c'.repeat(64)}:0` };
  const both = [satDid, original];
  const originalOnly = [original];

  function resolveExact(selected, requestedVersion) {
    if (!requestedVersion.startsWith(`${did}/`)) return null;
    const i = requestedVersion.slice(did.length + 1);
    if (!/^(0|[1-9][0-9]*)$/.test(i)) return null;
    const inscription = selected[Number(i)];
    if (!inscription) return null;
    const decoded = decodeCbor(inscription.metadata);
    if (decoded.id !== did || !Array.isArray(decoded['@context']) ||
        !decoded.verificationMethod?.some((method) => method.id === vm.id && method.controller === did) ||
        !decoded.assertionMethod?.includes(vm.id)) return null;
    return { didDocument: decoded, versionId: requestedVersion };
  }
  async function lookup(selected) {
    // The small one-publication report harness is passed the Originals items
    // projected from the fixture's index read. It does not resolve BTCO DIDs.
    const og = selected.filter((item) => item.metaprotocol === 'og');
    const read = { network, sat, tip, complete: true, holder, inscriptions: og.map((item) => item.position) };
    return computeReport({
      network, tip, depth: 1, satRead: { source: 'fixture:T3-015', bytes: utf8(JSON.stringify(read)) },
      inscriptions: og.map((item) => ({ id: item.position.id, contentType: resource.mediaType, metaprotocol: 'og',
        envelope: envelope({ contentType: resource.mediaType, metaprotocol: 'og', metadata: item.metadata, body }) })),
      signerHistories: [authorHistory],
    });
  }
  const resolved = resolveExact(both, versionId);
  ok(resolved?.didDocument.id === did && resolved.versionId === versionId, 'BTCO exact resolution: method DID and its linked-resource version (T3-015)');
  eq(resolved?.didDocument.verificationMethod[0], vm, 'BTCO exact resolution: returns the separately inscribed DID document (T3-015)');
  ok(resolveExact(originalOnly, versionId) === null && resolveExact(both, `${did}/1`) === null
    && resolveExact(both, `${did}/2`) === null && resolveExact(both, anchoring.versionId) === null,
    'BTCO exact resolution: neither absent versions nor OG inscriptions/checkpoints substitute for a BTCO document (T3-015, T3-016)');
  const withDoc = await lookup(both);
  const withoutDoc = await lookup(originalOnly);
  ok(defaultCheck(withDoc) && defaultCheck(withoutDoc) && withDoc.original === g.state.id
    && withoutDoc.original === g.state.id && withDoc.checkpoint === anchoring.versionId
    && withoutDoc.checkpoint === anchoring.versionId && withDoc.bitcoin.sat === did,
    'BTCO Originals lookup: the same signed Original and checkpoint with and without a method document (T3-015)');
}
