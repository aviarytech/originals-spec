# Tests for draft 4

These tests check whether a program reads an Original the way [draft 4](../spec/originals.md) says. They cover the checking rules: the log, both signatures, the author's identity, a file that carries its log, and what counts on Bitcoin.

They change no rule. Where a test and the specification disagree, the specification is right and the test is a bug.

No released software passes them. The Originals SDK follows an earlier draft and cannot run them.

## Run them

You need Node 20.19 or later, or [Bun](https://bun.sh), and a program that reads Originals.

```sh
npm install
ORIGINALS_READER="python3 my_reader.py" node conformance/run.mjs --adapter conformance/adapters/command.mjs
```

The run ends with exit code 1 if a case fails, or if a numbered rule is neither tested nor listed in [`not-covered.json`](not-covered.json).

| Option | What it does |
| --- | --- |
| `--only 4.4,8.3` | runs only the cases for these rules |
| `--files 04-author,08-bitcoin` | runs only these files of `cases/` |
| `--all` | prints every failure of a rule, not the first four |
| `--out results.json` | writes the result of every case |
| `--timeout 300` | seconds allowed for one case file. A case with no answer by then fails |

## Read the result

| Result | Meaning |
| --- | --- |
| pass | every check of the case was made, and held |
| pass as far as the adapter reports | the checks that could be made held, but the program does not report everything the case asks about |
| fail | at least one check did not hold |
| not offered by the adapter | the program has no such function. This is not a pass |

A pass here is not a security review, and says nothing about the rules in `not-covered.json`.

## What is not covered

[`not-covered.json`](not-covered.json) lists every rule without a case, and the rules of which only a part has one (`part` names what is left out), each with the reason. The run checks that every numbered rule has a case or is listed. It cannot see that a part of a rule is missing.

Where draft 4 leaves an answer open, a case accepts each answer that fits, or there is no case. In short: writing an Original, bundles, websites, wallets, and what an app shows to people.

## Test your program

The simplest way is a command, in any language. It reads one line of JSON at a time and answers each with one line. All bytes are base64, as `{"b64": "…"}`.

The first line is `{"hello": true}`. Answer with what the program does:

```json
{"name": "my reader", "can": ["check"], "gives": ["result", "reason", "version"], "warnings": ["branches"]}
```

`gives` and `warnings` list the members and warnings that the program reports. Leave out `gives` or `warnings` itself if the program reports everything in it. A check of anything that is not listed is counted as not made.

Every other line is `{"call": "check", "with": [evidence]}`. Answer with a report, or with `{"error": "…"}`.

A JavaScript program can instead export an adapter of its own: a function that returns `{ name, gives, warnings, check(evidence) }`, with bytes as `Uint8Array`.

### The evidence

Everything a reader may use. It must not fetch anything.

| Member | What it holds |
| --- | --- |
| `log` or `file` | the bytes of the log to judge, or of a file that may carry one |
| `copies` | other logs the reader holds, as bytes |
| `identities` | website identity histories the reader holds, each the bytes of a did:webvh 1.0 `did.jsonl` |
| `files` | other files to compare with the log, as bytes |
| `bitcoin` | what was read from Bitcoin, or `null` if nothing was |
| `sale` | the sat that is for sale, or `null` when there is no buyer's check |

`bitcoin` has `tip` (the block read up to), `index` (the name of the Bitcoin index), `searched` (whether every Originals inscription through `tip` was looked for), `unread` (sats that could not be read), `holders` (the holder of each sat) and `inscriptions`. A sat that is not in `unread` has been read in full. Each inscription has `sat`, `block`, `tx`, `index` (its place in the transaction), `metaprotocol`, `contentType`, `metadata` (the CBOR bytes), `body` and `others` (the names of any other fields it has, such as `pointer`). Each of the four before `others` is `null` when the inscription has none.

A Bitcoin identity has no member of its own. Its versions are among `inscriptions`: each is an inscription on the identity's sat with the DID document, as CBOR, in `metadata`.

### The report

| Member | What it holds |
| --- | --- |
| `result` | `verified`, `incomplete`, `invalid` or `unsupported`. `null` when a file has no log |
| `reason` | any text that is not empty |
| `version` | the `versionId` that the result applies to |
| `author.did`, `author.kind` | the author, and `website` or `bitcoin` |
| `identity.version` | the newest version of the author's identity that the reader held and could check |
| `warnings` | the names below, for the ones that apply |
| `file.log` | whether the file has a log block |
| `file.status` | `latest`, `older`, `no-match` or `not-proven` |
| `file.version` | the `versionId` of an entry that names the version the file matches |
| `file.shown` | the bytes to show, without the log block |
| `files` | one status for each of `files`, in the same order |
| `bitcoin` | `null` when nothing counted. Otherwise `network`, `sat`, `block`, `index`, `confirmations` and `holder`. `network` is `main`, `signet`, `testnet` or `regtest`. `block` is the block that was read up to. `confirmations` are those of the anchor or of the last inscription that counted: draft 4 does not say which |
| `buyer` | whether the buyer's check passed, or `null` without a sale |

| Warning | Rule |
| --- | --- |
| `branches` | 5.3: two branches |
| `copy-not-used` | 5.3 and 6.3: another copy or branch is not `verified` |
| `copy-not-counted` | part 9, step 2: the copy has an entry that has not counted on Bitcoin |
| `copy-fault` | part 9, steps 2 and 3: the copy has a fault that does not decide the result |
| `histories-disagree` | 4.5: two histories of the author's identity disagree |
| `key-removed` | 8.4: a newer version of the identity has removed a key |
| `claim-unchecked` | 8.5: an earlier claim cannot be checked yet |
| `not-searched` | 8.5: no search for other claims was made |
| `sat-taken` | 8.11: the named sat belongs to another Original |
| `sat-unread` | part 9, step 3: a sat could not be read |
| `test-network` | 8.9: this is a test |
| `ended` | 9.4: the Original was ended. Needed only with a buyer's check |
| `not-on-bitcoin` | 8.11: a sat is named, and nothing has counted on it. For a program that shows the OG number |

The names of the report's members and warnings are this suite's own. The specification says what a reader must tell, not what to call it.

An adapter may also offer `document(entry)`, which gives the DID document of rule 3.7. For a command, that is the line `{"call": "document", "with": [entry]}`, with `document` listed in `can`.

## How the cases are made

`lib/make.mjs` builds identities, logs, inscriptions and files from the rules. It never calls the program under test, and no expected result comes from a program's output. Before a run, its hash steps are tried on the first example that the specification prints. Each case is one good Original with one thing changed, where the rule allows that.

Where a case holds several copies, histories or inscriptions, the same evidence is also given in another order, and the result must be the same (9.5).

Keys come from fixed seeds and are worth nothing. The Bitcoin in the cases is made up. No case touches a network.
