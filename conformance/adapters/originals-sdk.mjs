// The Originals SDK (github.com/onionoriginals/sdk). Run with bun:
//
//   ORIGINALS_SDK=/path/to/sdk bun conformance/run.mjs --adapter conformance/adapters/originals-sdk.mjs
//
// Every method hands the suite's plain input to the SDK's own function and
// gives back what it said. Nothing here corrects a result.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const text = (b) => new TextDecoder().decode(b);
const KIND = { 'text-block': 'text', 'json-member': 'json' }; // the SDK's names for the carriers

export default async function sdk() {
  const root = process.env.ORIGINALS_SDK;
  if (!root) throw new Error('set ORIGINALS_SDK to a checkout of the SDK with its packages installed');
  const og = await import(resolve(root, 'packages/vh/src/og/index.ts'));
  const verify = (evidence) => og.verifyOriginal(evidence);
  return {
    name: 'Originals SDK', og,
    verify,
    defaultCheck: og.defaultCheck,
    transferCheck: og.transferCheck,
    originalsIndex: () => true, // the evidence set takes an index of Originals inscriptions (P9.16)
    derive: (entry) => og.deriveDocument(entry),
    async readCarried(file, { hint, histories, resolve: ask, bitcoin } = {}) {
      const r = await og.readCarriedFile(file, { hint, histories, bitcoin, ...(ask ? { resolveSigners: async (did) => (await ask(did)) ?? undefined } : {}) });
      const report = r.report;
      const refused = report && (report.axes?.history === 'invalid' || report.axes?.binding === 'unbound');
      return {
        carrier: r.carrierStatus === 'none' ? null : KIND[r.carrier?.kind] ?? r.carrier?.kind ?? null,
        log: !r.log ? null : r.log.status === 'invalid' || refused ? 'invalid' : 'parsed',
        bytes: r.bytes ?? null, overall: r.overall.status, reason: r.overall.reason, version: r.version, report, kind: r.kind, completeness: r.completeness,
      };
    },
    writeCarried: (version, entries, { disclosed } = {}) => og.writeCarriedOgFile(version, entries, { disclosed: disclosed ? og.carriedOgDisclosure(entries) : undefined }),
    carriedDisclosure: (entries) => JSON.stringify(og.carriedOgDisclosure(entries)),
    writeBundle({ original, log, entries, checkpoint, signers, resources, missing = [] }) {
      return og.buildPackage({ original, assetLog: log, versionIds: entries.map((e) => e.versionId), checkpoint, signers, resources, missing }).archive;
    },
    writePublication: ({ entries, body }) => og.buildPublication({ entries, body }).map((p) => p.envelope),
    async fetch(locator, kind, options) {
      const r = await og.fetchEvidence(locator, kind === 'bundle' ? 'package' : kind, options);
      return { status: r.status, reason: r.code, bytes: r.input?.bytes };
    },
    checkAlias: (aliasLog, original, entry) => og.checkAlias(aliasLog, original, entry),
    resourceHeaders: (mediaType) => og.resourceHeaders(mediaType),
    /** The host on the SDK's file store, as its own server runs it, so that it can be closed and opened again. */
    host: () => sharedHost(mkdtempSync(join(tmpdir(), 'og-host-'))),
    async httpHost() {
      const { createOgRoutes, ogFileStore } = await routes(); const dir = mkdtempSync(join(tmpdir(), 'og-http-'));
      const store = ogFileStore(dir); const handler = createOgRoutes({ store });
      return {
        async submit(s) {
          const body = JSON.stringify({ ...s, resources: s.resources.map((r) => ({ digest: r.digest, bytes: Buffer.from(r.bytes).toString('base64') })), identities: identities(s) });
          const url = 'https://host.example/og/saves'; const res = await handler(new Request(url, { method: 'POST', body }), new URL(url));
          return { ...(await res.json()), status: res.status };
        },
        log: (o) => store.readLog(o),
      };
    },
    /** What the SDK serves under a did:webvh alias, and where. */
    hosted({ alias, aliasLog, original, log, signers, resources, versions }) {
      const layout = og.hostedLayout(alias, versions);
      return { aliasLog: layout.aliasLog, root: layout.bundleRoot ?? layout.packageRoot, resources: layout.resources, files: og.hostedFiles({ aliasLog, original, assetLog: log, signers, resources }) };
    },
    sameReport: og.sameReport,
    warnings: (report) => og.presentationWarnings(report).map((w) => w.message),
    localCopy: (evidence) => og.verifyLocalCopy(evidence),
    /** The SDK's readers of ordinary VH logs, which know nothing of Originals. */
    async genericLog(text) {
      const vh = await import(resolve(root, 'packages/vh/src/index.ts'));
      const entries = text.trim().split('\n').map((l) => JSON.parse(l)); const id = entries[0].state.id;
      const log = await vh.verifyLogText(text, { specialisation: vh.vhLog10 }); const resolved = await vh.resolveDidVh(id, { didLog: text });
      return { log: log.failure ? 'refused' : 'accepted', resolved: resolved.didDocument ? 'accepted' : 'refused' };
    },
    async genericHashes(scidInput, hashInputs) {
      const vh = await import(resolve(root, 'packages/vh/src/log/index.ts'));
      return { scid: vh.computeScid(scidInput), hashes: hashInputs.map((x) => vh.vhHash(x)) };
    },
  };
  async function routes() { return import(resolve(root, 'packages/host/src/og-routes.ts')); }
  function identities(s) { return s.identities.map((i) => ({ did: i.did, log: typeof i.log === 'string' ? i.log : text(i.log) })); }
  async function sharedHost(dir) {
    const store = (await routes()).ogFileStore(dir); const host = new og.SharedHost(store);
    return { submit: (s) => host.submit({ ...s, identities: identities(s) }), log: (o) => store.readLog(o), reopen: () => sharedHost(dir) };
  }
}
