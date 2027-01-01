# Tests for draft 4

These tests check whether a program reads and writes Originals the way [draft 4](../spec/originals.md) says.

- **Reading:** the log, both signatures, the author's identity, a file that carries its log, bundles, a folder on a website, and what counts on Bitcoin.
- **Writing:** signing an entry, putting a log on a file, making a bundle, and preparing an inscription.

A program need not do all of this. What it does not offer is counted apart, and never as a pass.

They change no rule. Where a test and the specification disagree, the specification is right and the test is a bug.

No released software passes them. The Originals SDK follows an earlier draft and cannot run them.

## Run them

You need Node 20.19 or later, or [Bun](https://bun.sh), and a program that reads or writes Originals. The tests for websites start servers of their own on `127.0.0.1`. Those for the limits of a fetch wait for the time to run out, so they take about a minute.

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

Where draft 4 leaves an answer open, a case accepts each answer that fits, or there is no case. In short: what an app shows to people, and what a wallet does.

## Test your program

The simplest way is a command, in any language. It reads one line of JSON at a time and answers each with one line. All bytes are base64, as `{"b64": "…"}`.

The first line is `{"hello": true}`. Answer with what the program does:

```json
{"name": "my reader", "can": ["check"], "gives": ["result", "reason", "version"], "warnings": ["branches"]}
```

`gives`, `warnings` and `tells` list what the program reports. Names in `gives` are the ones of the tables below, with a dot where a member is inside another, such as `author.did`, `bundle.files` or `shown.original`. `warnings` and `tells` hold names from their own tables. Leave one of the three out if the program reports everything in it. A check of anything that is not listed is counted as not made.

Every other line is `{"call": "check", "with": [evidence]}`. Answer with a report, or with `{"error": "…"}`.

A JavaScript program can instead export an adapter of its own: a function that returns `{ name, gives, warnings, tells, check(evidence), … }`, with bytes as `Uint8Array`.

`can` lists the functions that the program offers. Each is a call of its own, with the same form as `check`, and starts with nothing but what it is given: no connection, lookup or history of an earlier call.

| Function | What it is asked to do |
| --- | --- |
| `check(evidence)` | check an Original, from the evidence alone |
| `bundle(evidence)` | open a bundle and check what it holds |
| `visit(evidence)` | fetch a folder from a website and check what it holds |
| `folder(did)` | say where the folder for a `web` address is |
| `serve(original)` | serve an Original's files as a website |
| `document(entry)` | give the DID document of rule 3.7 |
| `write(request)` | sign one entry |
| `carry(request)` | put a log on a file |
| `pack(request)` | make a bundle |
| `inscribe(request)` | prepare the inscriptions for a log |

### The evidence

Everything that `check` may use. It must not fetch anything.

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

`document(entry)` is given one entry, and answers with the DID document.

### Bundles

`bundle` is given the same evidence, with `bundle`, the bytes of a ZIP file, in place of `log`. It answers with the same report and these members.

| Member | What it holds |
| --- | --- |
| `bundle.refused` | whether the bundle was refused, as 6.6 asks. Then `result` is `null` |
| `bundle.files` | the status of each file, by its digest: the ones of `file.status`, or `missing` |

`result` is also `null` when the bundle has no log. The files in the bundles here are stored or packed with deflate.

### Websites

`visit` is given the evidence with these members in place of `log`.

| Member | What it holds |
| --- | --- |
| `address` | the address of the folder, which ends in `/` |
| `fetch` | `false` when the person has turned fetching off |
| `network` | the made-up internet of this case |

No case needs a real website, and a program must not use one. `network` says how to reach the ones of the case:

- `authority` is the one certificate authority to trust, in PEM.
- `lookup` gives, for a name, what each lookup of it answers: a list of addresses for the first lookup, one for the second, and so on. The last one repeats. A name that is not there does not exist.
- `connect` gives, for an address, the port on `127.0.0.1` where it is served. Connect there instead, after every check that the program makes of the address itself, and use the real name for TLS and for `Host`.

The servers of a case note every connection and every request, so a case can see what a program did and not only what it says. They answer `GET` and `HEAD`, and a program may ask again for something that failed. The report is the one for a bundle, with `result` as `null` when no log was fetched, and with `author.confirmed`: whether the author's own website gave a history that holds the version the entry names (7.5).

`folder` is given a `did:webvh` address and answers `{"url": "https://…/originals/"}`.

`serve` is given `log`, `identity` and `files`, as bytes, and answers `{"url": "http://127.0.0.1:…/"}` with the folder's address. Add `"apart": true` if files are served from an address where nobody signs in, in place of a sandbox.

### Writing

Each of these answers `{"refused": "why"}` when the program will not do what it was asked. `tells` is a list of what the program tells the person, by the names below.

`write` is given one change to sign, and answers with `log`, the bytes of the whole new log.

| Member | What it holds |
| --- | --- |
| `log` | the log so far, or `null` for a new Original |
| `author` | `did`, `history` (the bytes of a website identity's log, or `null`), `versionId` (its newest version) and `keys`. Each key has `id`, `type` (`Ed25519` or `ML-DSA-44`) and `seed`, 32 bytes |
| `change` | any of `name`, `file` and `mediaType` together, `metadata`, `web`, `btc`, and `end: true`. A member with `null` is to be removed |
| `copies` | other logs the author knows of |
| `bitcoin` | what was read from Bitcoin, as in the evidence, or `null` |
| `wallet` | `outputs`, a list of lists: the sats in each output of the author's wallet. Or `null` |

It may also answer with `shown`, what the author is shown before signing (4.6): `original`, the identifier, and `changes`, the names of the members of the state that change, or `["end"]`.

`carry` is given `file`, `mediaType` and `log`, and answers with `file`, the bytes with the log on them. Here the log counts as checked, because the request does not hold everything that a check needs. The same goes for `pack`.

`pack` is given `log`, `identity` and `witness` (the bytes of the author's `did.jsonl` and `did-witness.json`, or `null`) and `files`, and answers with `bundle`, the bytes of a ZIP file. The suite reads files that are stored or packed with deflate, with or without ZIP64.

`inscribe` is given `log`, `identities` (as in the evidence), `file` (or `null`), `bitcoin` and `wallet`, and answers with `inscriptions`, in the order to make them. Each has `sat`, `metaprotocol`, `contentType`, `metadata` (the list of pushes, each as bytes), `body` and `others`. Nothing is sent to Bitcoin. When nothing is left to inscribe, an empty list is as good as a refusal.

| Name in `tells` | Rule |
| --- | --- |
| `name-a-sat-soon` | part 10: the log will soon be too long for one inscription, and names no sat |
| `whole-history` | 6.1: the whole history goes along with the file |
| `cost` | 8.10: what the inscription costs |
| `public-for-good` | 8.10: everything inscribed is public for good |
| `same-output` | 8.10: the same wallet output also holds the sat of the author's identity |

The keys that a case hands out come from fixed seeds. Never use one for anything else.

## How the cases are made

`lib/make.mjs` builds identities, logs, inscriptions and files from the rules, `lib/zip.mjs` the bundles, and `lib/site.mjs` the websites. None of them calls the program under test, and no expected result comes from a program's output. What a program writes is read and compared with the rules by `lib/judge.mjs`. Before a run, its hash steps are tried on the first example that the specification prints. Each case is one good Original with one thing changed, where the rule allows that.

Where a case holds several copies, histories or inscriptions, the same evidence is also given in another order, and the result must be the same (9.5).

Keys come from fixed seeds and are worth nothing. The Bitcoin in the cases is made up. No case leaves this computer.
