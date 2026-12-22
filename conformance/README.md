# Conformance suite

These tests run an implementation of the Originals specification against the test matrix in [section 12](../spec/12-conformance.md). They change no rule. Where a case and the specification disagree, the specification is right and the case is a bug.

The files in `vectors/` check that the published examples are right. This suite checks that an implementation is.

## Run it

```sh
npm install
ORIGINALS_SDK=/path/to/sdk bun conformance/run.mjs --adapter conformance/adapters/originals-sdk.mjs
```

The SDK checkout needs its own packages installed. The run ends with exit code 1 if any row fails.

| Option | What it does |
|---|---|
| `--only T14-025,T7-062` | runs only these rows |
| `--files 08-fetch,09-anchor` | runs only these files of `cases/` |
| `--all` | prints every failure of a row, not the first four |
| `--out results.json` | writes the result of every row and case |
| `--timeout 300` | seconds allowed for one case file; a case with no answer by then fails its row |

## Read the result

- A row passes only when all its cases pass.
- A label, value or reason that the matrix or a rule fixes must match exactly. A report's form is checked on every report the run sees, and decides T7-048, T14-094 and T14-101.
- When a row fixes the result but an implementation names another rule as the reason, the case still passes and the run notes it (`wrongRules` in the results file).
- "The adapter does not offer" means that the implementation has no such function. It is not a pass.

## What is covered

The matrix has 472 rows. 423 have at least one case. The other 49 are in [`not-covered.json`](not-covered.json), each with the reason: they are about what an app shows, an SDK's own storage, a live wallet or node, image encoding, a live resolver, or an input that the evidence set has no field for. A run over all files says if a row is in neither place.

## Test another implementation

Write a module whose default export returns an object with the functions your implementation has. `adapters/originals-sdk.mjs` is a complete example. Only `verify` is needed to start; a case that needs a function you leave out is counted as not offered.

| Function | Gives |
|---|---|
| `verify(evidence)` | the P14.25 report for an evidence set (P7.17) |
| `defaultCheck(report)`, `transferCheck(…)` | the checks of P7.22 |
| `derive(entry)` | the DID document of P14.9 |
| `readCarried(file, options)`, `writeCarried(version, entries, options)`, `carriedDisclosure(entries)` | carried logs (P7.11 to P7.16) |
| `writeBundle(…)`, `writePublication({ entries, body })` | a bundle's bytes, and the envelopes of an inscription |
| `fetch(locator, kind, options)`, `checkAlias(…)`, `resourceHeaders(mediaType)`, `hosted(…)` | web fetching, aliases and hosting |
| `host()`, `httpHost()` | a shared host (P6.7), and the same over HTTP |

The remaining, smaller functions are in the example.

## How the cases are made

`lib/world.mjs` builds logs, identities, sats and inscriptions from the rules, on the signing and encoding code in `vectors/tools/lib.mjs`. `lib/carriers.mjs` writes carried files. Nothing in `lib/` or `cases/` calls the implementation under test to work out an expected result. `lib/vectors.mjs` reads the published vectors for the rows that use them.

Keys come from fixed seeds, so a run can be repeated, and are worth nothing. Every sat and inscription is synthetic; no case reads or writes a Bitcoin network.
