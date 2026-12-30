# Originals specification

**Specification Status:** [[badge: Draft 4]] Early draft

**Date:** 22 December 2026 · Method value `og:1.0-draft.4`

**Latest draft:**
  [https://aviarytech.github.io/originals-spec](https://aviarytech.github.io/originals-spec)

Editors:
~ Brian Richter ([Aviary Tech](https://aviary.tech))

Participate:
~ [GitHub repo](https://github.com/aviarytech/originals-spec)
~ [File an issue](https://github.com/aviarytech/originals-spec/issues)
~ [Commit history](https://github.com/aviarytech/originals-spec/commits/master)

------------------------------------

An Original is a file with a signed history that anyone can check, and that can live on one Bitcoin sat.

A file on its own cannot show who signed it or which version it is, and a website that says so can change or disappear. An Original carries that record itself, so anyone with a copy can check it. The sat gives it one holder at a time, who can sell it on.

This is the whole specification, in 12 short parts and about 6,500 words.

**Status: early draft.** It has not run on Bitcoin, no outside security expert has reviewed it, and the Originals SDK does not support it. No Original has been made in this format yet. One of the two signature methods, `mldsa44-jcs-2024`, is itself an early W3C draft marked as not for production use.

This draft replaces the earlier, longer specification. Today’s Originals software follows that one, and its last version is kept as [draft 3](draft-3/index.html).

## 1. What an Original is

An Original is one digital file with a signed history. It makes four promises.

1. **The file is exact.** Each version is pinned to its exact bytes. The same picture saved again is a different file.
2. **The author never changes.** The first entry fixes the author, and only the author can make a new version.
3. **Anyone can check it.** The signatures travel with the history, so nobody has to trust the place it came from.
4. **It can live on one sat.** Bitcoin then fixes the order of the history, and whoever holds the sat holds the Original. Holding it does not make them the author.

An Original does not prove that the author made the work, owns the rights to it, or told the truth about it. It proves who signed what, and on Bitcoin, in which order.

It also does not prove that it is the only Original of that file. The same file can be in many Originals, by the same author or by others.

An Original can be kept in files, on the web and on Bitcoin, in any mix. Parts 6, 7 and 8 take them in that order.

The words MUST, MUST NOT, SHOULD and MAY have the meaning given in [BCP 14](https://www.rfc-editor.org/info/bcp14).

## 2. Words used here

| Word | Meaning |
| --- | --- |
| Log | The whole history of one Original, oldest entry first |
| Entry | One signed step in the log |
| Version | The file as one entry names it. A new version is a new file or a new media type. The member `versionId` is something else: it numbers entries and identity versions |
| DID | A decentralized identifier: a name, such as `did:webvh:…`, that comes with a public document listing the keys that may sign for it |
| Author | The identity that signs every entry. It is a DID |
| Bitcoin identity | An author identity of the kind `did:btco`, kept on a sat of its own |
| Website identity | An author identity of the kind `did:webvh`, kept on a website |
| Identity version | One numbered state of an author identity, with the keys it had then |
| Sat | The smallest unit of bitcoin. Each has its own number, given by the order in which it was mined |
| Inscription | Data written into a Bitcoin transaction and attached to one sat |
| Anchor | The first inscription that counts for an Original |
| Holder | Whoever holds the sat of an anchored Original |
| Chain order | By block, then by transaction in the block, then by inscription in the transaction |
| Carried file | A picture, web page or text file with its own log added at the end |
| Bundle | A ZIP file with the log, the author’s history and the files |
| Writer, reader | Software that makes Originals, and software that checks them |

## 3. The log

**3.1 File.** The log is a text file named `did.jsonl`. Each line is one entry, written as a JSON object in UTF-8 and ended by a line feed.

**3.2 Strict JSON.** Numbers MUST be whole numbers between −9,007,199,254,740,991 and 9,007,199,254,740,991, written without a decimal point or exponent, and never as `-0`. Programs can read bigger numbers differently, and write one number in several ways, so the same entry could get two fingerprints. A decimal value is written as text. A reader MUST refuse a repeated member name, broken Unicode, or nesting deeper than 64 levels.

**3.3 Nothing unknown.** Every object has exactly the members listed here, except the contents of `metadata`. A reader MUST refuse a log with any other member, a missing member, or a value of the wrong type.

An entry has five members.

| Member | What it holds |
| --- | --- |
| `versionId` | The entry number, a hyphen and the entry’s fingerprint, such as `2-Qmaz1r3x…` |
| `versionTime` | When the author says they signed, in UTC, such as `2026-01-02T00:00:00Z`, with at most three decimals. Each MUST be a real date and time, later than the one before. A writer MUST use the present time |
| `parameters` | First entry: exactly `method`, which is `og:1.0-draft.4`, and `scid`. Later entries: `{}`, or `{"deactivated": true}` to end the Original |
| `state` | The Original as it stands after this entry, in full |
| `proof` | The author’s two signatures |

The `state` has four required members and three optional ones.

| Member | What it holds |
| --- | --- |
| `id` | The Original’s identifier, `did:og:` followed by the `scid` |
| `author` | The author’s identity, `did`, and the version of that identity used to sign, `versionId` |
| `name` | A title of 1 to 1,024 characters, counted as UTF-16 units |
| `resource` | The file: `mediaType` in lowercase and without parameters, `size` in bytes, and `digest` |
| `metadata` | Optional. Any JSON object the author wants to sign |
| `web` | Optional. One `did:webvh` address for the Original |
| `btc` | Optional. The sat for the Original, as a `did:btco` identifier |

**3.4 Fingerprints.** Every fingerprint is a SHA-256 multihash (`0x12`, `0x20`, then the 32 bytes) in base58btc. Entries are put in [JCS](https://www.rfc-editor.org/rfc/rfc8785) form first, so spacing and member order do not matter. A `digest` is the fingerprint of the file’s bytes with `z` in front.

**3.5 The identifier.** Take the first entry without `proof`. Write `{SCID}` for `versionId`, for `scid` and inside `id`. Its fingerprint is the `scid`. To check it, set `versionId` to `{SCID}`, put `{SCID}` back everywhere the `scid` appears, and compare. A finished entry MUST NOT contain that placeholder anywhere.

**3.6 The chain.** An entry’s fingerprint covers the entry without `proof`, with `versionId` set to the `versionId` of the entry before it. For the first entry, `versionId` is set to the `scid`. So changing any old entry breaks every entry after it.

These hash steps are the ones did:webvh uses, so code for them can be reused. A did:webvh checker cannot check an Original, because the rules on signatures and Bitcoin are different.

**3.7 The DID document.** `did:og` is a DID method. The document for a version is worked out from its state and never stored: `id` is the Original, `controller` is the author’s `did`, `alsoKnownAs` lists `web` and `btc` when present, and there is one service with the `id` `#files`, the `type` `OriginalsFiles` and `resource` as its `serviceEndpoint`. A general DID tool that shows this document has not checked the Original.

This is a complete first entry, from a test Original called “Field notes”. The signatures are cut short here.

```json
{
  "versionId": "1-QmNNacPdBUNYHJ9PSLGSmgbXBmffkFxuekPdFtcEHfJjDL",
  "versionTime": "2026-01-01T00:01:00Z",
  "parameters": {
    "method": "og:1.0-draft.4",
    "scid": "QmfT4uqcLMDWouRURrrZRH8Hs6nb48L4ffvqxuGKAnHrhv"
  },
  "state": {
    "author": {
      "did": "did:webvh:QmSBDBytTt3crDikH2abC5Q3cWrMWY9TvoGr8BJGExGJPj:author.example",
      "versionId": "1-Qmbx28i7ixkLR6CQKZgamfC9RVepZoM7KCUCtBta46YniE"
    },
    "id": "did:og:QmfT4uqcLMDWouRURrrZRH8Hs6nb48L4ffvqxuGKAnHrhv",
    "name": "Field notes",
    "resource": {
      "digest": "zQmdvFJ4gaexH7x5R8H7o6Zbykni8wMNyN1ezdMLrVEa9Ng",
      "mediaType": "text/markdown",
      "size": 28
    }
  },
  "proof": [
    {
      "cryptosuite": "eddsa-jcs-2022",
      "proofPurpose": "assertionMethod",
      "proofValue": "z524pXt1vj3Mzo…",
      "type": "DataIntegrityProof",
      "verificationMethod": "did:webvh:QmSBDBytTt3crDikH2abC5Q3cWrMWY9TvoGr8BJGExGJPj:author.example#key-1"
    },
    {
      "cryptosuite": "mldsa44-jcs-2024",
      "proofPurpose": "assertionMethod",
      "proofValue": "uhwGHemjqp-TjF…",
      "type": "DataIntegrityProof",
      "verificationMethod": "did:webvh:QmSBDBytTt3crDikH2abC5Q3cWrMWY9TvoGr8BJGExGJPj:author.example#pq-1"
    }
  ]
}
```

## 4. The author and the signatures

**4.1 Two kinds of identity.** The author’s `did` is a [did:btco](https://github.com/decentralized-identity/labs-ordinals-plus/tree/cff856aceefcc9349b2371d479bd32f411a8720b/specs/btco-did-method/v0.2.0) or a [did:webvh](https://identity.foundation/didwebvh/v1.0/). Each author chooses. The author’s keys, and every change of keys, live only in that identity. An ended identity stays ended. Nothing after that is a version of it.

A version of a Bitcoin identity is written as its `did`, a slash and a number, such as `did:btco:1234567890/0`. The number is the place of that inscription among all the inscriptions on the sat, counted from 0 in chain order. An inscription without a DID document for that identity still uses up a number, but it is not a version.

**4.2 The author never changes.** Every entry MUST name the same `author.did` as the first. A website identity may move to a new address by the rules of its own method, and stays the same identity. After a move, `author.did` stays as it was, and a proof names the key the way the identity’s own document names it at that version. Two addresses are the same identity only if they carry the same `scid` and both appear in one valid history. If the reader holds no such history, the identity version is missing. The `author.versionId` MUST NOT go back to an older version than an earlier entry named.

**4.3 Two signatures.** `proof` holds exactly two [Data Integrity](https://www.w3.org/TR/vc-data-integrity/) proofs over the entry, in either order. One uses `eddsa-jcs-2022` with an Ed25519 key. The other uses [mldsa44-jcs-2024](https://www.w3.org/TR/2026/WD-vc-di-quantum-resistant-1.0-20260616/) with an ML-DSA-44 key. To forge an entry for an identity version that already exists, someone would have to break both. Taking over the identity itself is another way in, because that can add a version with new keys. Each proof has exactly `type`, `cryptosuite`, `verificationMethod`, `proofPurpose` (`assertionMethod`) and `proofValue`.

**4.4 Five checks.** For each proof, a reader MUST confirm all of these at the identity version that the entry names.

1. The identity’s history is valid up to that version, and the identity has not been ended there. Nothing after that version can fail this check, and the 1,000 limit counts only up to it. Later versions matter only for rule 4.5 and for warnings.
2. The key is written inside that version’s DID document, and the document’s own identity controls it.
3. The key is listed under `assertionMethod`.
4. The key is not one that controls the identity’s own log.
5. The signature is valid for that key, and the key type is the right one for the proof.

A link or claim in any other document gives a key no authority.

**4.5 The last entry needs a key still in use.** The last entry’s two keys MUST also be listed in the newest version of the author’s identity that the reader holds, and that version MUST NOT be ended. If a key was replaced, the author signs one more entry, which may change nothing else. That entry vouches for everything before it. If the author’s identity has ended, an Original that is not on Bitcoin can only be `incomplete`. On Bitcoin, part 8 says which version is the newest.

Two histories of one identity disagree when neither is the start of the other. A reader that holds two such histories MUST say so. It can check an entry against either one, but an Original that is not on Bitcoin is then `incomplete` at best.

**4.6 Before signing.** Software MUST show the author which Original they are signing and what changes. A key used for Originals SHOULD NOT be used for anything else.

## 5. Changing and ending

**5.1 A change** is a new entry with the full new `state`. Leaving out an optional member removes it, except `btc`, which stays for good once named. So every later entry MUST repeat it. Versions of the file are counted from 1, and an entry that changes only the name or metadata does not add a version.

**5.2 Ending** is an entry with `{"deactivated": true}` and an unchanged `state`, except that `author.versionId` may be newer. Nothing can follow it. On Bitcoin, the Original stays checkable. Off Bitcoin, it becomes `incomplete` for good if the author later changes keys, because no later entry can vouch for it.

**5.3 Two branches.** Two different entries that follow the same entry make two branches. Off Bitcoin nothing can say which is right, so a reader MUST show both and MUST NOT choose by date, length or website. A branch that is not `verified` when it is checked alone does not count, but the reader MUST warn about it. Going on Bitcoin settles it, unless the branches name different sats. Then rule 8.5 decides, and only if the reader finds both claims.

**5.4 Copies of one entry.** Two copies that differ only in `proof` are the same entry. A bad proof in one copy does not spoil the other, and a good one does not mend it.

## 6. On files

**6.1 Carried files.** The log goes in one log block after the last byte of the file (12.6). Only these types can carry one, and text MUST be UTF-8. Anything else goes in a bundle.

- `image/png`, `image/jpeg` and `image/gif`, after the picture’s own end mark, where programs stop reading
- `text/plain`, in plain sight
- `text/html`, `text/markdown` and `image/svg+xml`, inside a comment

The file of the Original is only the bytes before the log block. So adding or removing one changes nothing in the Original and needs no signature. The log block does not hold the history of a website identity. A bundle does (6.5).

The last entry in the log block MUST name that very file. A writer MUST refuse a picture without its end mark, or a page that programs would show differently with the comment added, such as one that ends inside an open tag. It MUST tell the person that the whole history goes along. It MUST NOT sign or inscribe a file with a log block still on it.

**6.2 Reading one.** Anyone can put any log after any file. So a reader splits every file that ends in a log block, changes no other byte, and checks the log by part 9. The file matches a version only if its size and digest are in the log that the result is about, which may not be the log in the file. Any log block on it MUST be plain or inside a comment, as 6.1 gives for the media type there. A reader checks nothing else from 6.1. If several versions match, the newest one is meant. If what is left still ends in a log block, it matches nothing.

A file that matches is proven only if the result is `verified`, or if that version counted on Bitcoin (8.6). If it is not proven, the reader MUST say so and MUST NOT call it a match. It says that, or that nothing matches, before anything else. If the match is an older version, the reader MUST say that. It MUST show only the bytes before the log block, and MUST treat a match as its signed media type, whatever its name says.

**6.3 When copies differ.** A reader may hold several copies of a log with the same `id`. Other copies that fail step 1 of part 9 are left out. If none has counted on Bitcoin, it checks each copy alone and uses the longest one that is `verified`. If another `verified` copy is not the start of that one, they are two branches (5.3). A copy that is not `verified` changes nothing, but the reader MUST warn about it. If none is `verified`, the result is for the copy it was asked about.

**6.4 When the log is lost.** Sites and apps that save a file again often drop the log block or change the file. Without a log block, a reader MUST say only that it found no log it can read, and not that the file is fake. If nothing else changed, the file still matches any other copy of the log.

**6.5 Bundles.** A bundle is a ZIP file that holds:

- `did.jsonl`, the log
- `author/did.jsonl`, the history of a website identity, with `author/did-witness.json` if that history uses witnesses
- `files/`, with each file named by its `digest`

Files may be left out, and the reader reports them as missing. A Bitcoin identity, and anything about a sat, is always read from Bitcoin.

**6.6 Safe opening.** Before and while unpacking, a reader MUST keep to the limits in part 10, and MUST refuse absolute paths, `..`, links and repeated names. It MUST go by the list at the end of the ZIP, and refuse a bundle with any file that the list leaves out or describes differently. Opening a bundle or a carried file MUST NOT replace or remove any history that the reader already holds.

## 7. On the web

**7.1 Where things are.** An Original on the web is a folder with the same contents as a bundle (6.5). The site may offer carried files too. If the Original has a `web` address, the folder is named `originals` and sits beside that address’s own log, whose DID document MUST list the Original under `alsoKnownAs`.

**7.2 No authority.** A web address only says where to look. A website can be out of date or leave things out, so a reader checks everything itself.

**7.3 Safe fetching.** A reader that fetches MUST use HTTPS, refuse redirects, refuse private and local network addresses both before and after looking up the name, connect only to the address it checked, and stop at the limits in part 10. Fetching tells a website who is checking, so the person or program asking MUST be able to turn it off.

**7.4 Safe display.** A valid signature does not make a file safe. A website MUST serve each file with its signed media type and MUST NOT let the browser guess another. Files that can run code, such as HTML and SVG, MUST be shown in a sandbox or from an address with no sign-in. Names and metadata MUST be shown as plain text.

**7.5 Website names.** An app MUST NOT show a website as the author’s unless it fetched the identity’s history from that website itself, and that history holds the version the entry names. Otherwise it MUST say “website not confirmed”.

## 8. On Bitcoin

**8.1 Naming the sat.** Any entry MAY name a sat, in `btc`. Once named, it never changes. Naming it in the first entry is safest, because then no other sat can ever count, and a writer SHOULD do that for anything made to be sold.

Before signing the entry that names the sat, a writer MUST check that the author’s wallet holds the sat, that no Originals inscription is on it, that no other Original it knows of has named it, and that this Original has not already named another sat on another branch. The sat MUST NOT be the author’s own `did:btco` sat, and with a Bitcoin identity both sats MUST be on the same network. A reader MUST refuse a log that breaks either rule.

**8.2 Going on Bitcoin.** The author inscribes the log on the sat it names. That inscription is the anchor. The author’s wallet MUST keep the sat until then. A seller can break that rule, so a buyer relies on the buyer’s check (9.4), which only an anchored Original can pass. If the sat is lost first, the author can no longer put the Original on Bitcoin, but whoever has the sat and the log can, and they become its holder. The file itself can go in the inscription if it fits. Otherwise it is not on Bitcoin, and someone has to keep a copy.

**8.3 What counts.** Read the Originals inscriptions on the sat in chain order. One counts only if all of these are true. Otherwise it changes nothing.

1. It follows the format in part 12.
2. Its entries carry on from the last entry that counted. If none has counted yet, they start from a first entry.
3. Every entry passes parts 3, 4 and 5 and what 8.1 asks of a log, and the last one names this sat.

An inscription that repeats an entry that already counted does not count. Once an Original’s log has counted on a sat, the sat belongs to that Original for good. When two inscriptions carry on from the same entry, the first in chain order wins. Dates never decide anything here.

**8.4 Keys on Bitcoin.** With a Bitcoin identity, every identity version that an entry names MUST already be on the identity’s own sat before the inscription, in chain order. The newest version, for rule 4.5, is the latest one there before the inscription. So removing a key takes effect at once. With a website identity, rule 4.5 does not apply on Bitcoin, because a website cannot prove when a key was removed. A reader MUST warn if a newer version it holds has removed the key.

**8.5 If two sats claim the same Original.** This can only happen when the sat was named after the first entry. The claim that counted first on Bitcoin, in chain order, wins. A claim counts only once it passes every check. A reader MUST say through which block it searched for other claims, or that it did not search. If an earlier claim cannot be checked yet, the reader MUST warn and name the sat. That claim does not change the result, but it fails a buyer’s check (9.4).

**8.6 Missing evidence.** If an identity version that an entry names cannot be found, first make every check that does not need it. An inscription that fails one does not count. If it passes them all, the reader MUST stop at that inscription, report `incomplete` and show the last version that counted. It MUST NOT skip ahead. With a Bitcoin identity whose sat has been read in full, a version that is not there does not exist, so the inscription does not count. In a copy that is not on Bitcoin, the same gap makes the result `incomplete`.

**8.7 The holder.** Whoever holds the sat holds the Original. Selling the Original means moving the sat. Holding gives no right to change anything. But a change takes effect only when it is inscribed on the sat, so it needs both the author’s signature and the holder’s help. A signed entry has no end date: a holder can inscribe it later if it still carries on from the last entry that counted. With a Bitcoin identity, that stops when the author removes the key (8.4).

**8.8 Confirmations.** An inscription counts at one confirmation. A buyer’s check needs six. If Bitcoin replaces a block, work the result out again.

**8.9 Test networks.** A sat on a test network makes a test. Apps MUST label it as one, and it never competes with a sat on the main network.

**8.10 What people are told.** Before inscribing, a writer MUST tell the author the cost, that everything inscribed is public for good, and whether the same wallet output also holds their Bitcoin identity’s sat, since both would move together. Before a sale completes, an app MUST show the buyer whether the author has a Bitcoin identity or a website identity, taken from the checked log.

**8.11 OG number.** The OG number is the number of the named sat. An app that shows one MUST show it in full, SHOULD group it in threes, such as `1 927 917 275 413 739`, and MUST NOT show one for an Original without a sat.

Anyone can name a sat they do not hold. So until the Original is on Bitcoin, an app MUST show the number together with “not on Bitcoin yet”. If the reader can see that the sat already belongs to another Original, it MUST say so, and the app MUST NOT show the number.

## 9. How to check an Original

1. Read the copy you were given. If it is a file with a log block at its end, split it first (6.2). If there is no log at all, there is nothing to check yet. If its `method` is one this reader does not know, report `unsupported` and stop. If it is not written as 3.1 and 3.2 say, has no text for `method` or `id` in its first entry, or is over a limit for a log or an entry, report `invalid` and stop.
2. Read every sat that any entry names, in this copy or another one you hold, and any other sat where the reader knows of a log with the same `id`, and follow part 8. If a log with that `id` counted, the result is about that log and not the copy. Any other entry in the copy has not counted, and a fault in the copy is only a warning.
3. If no log with that `id` counted, look for a sat that could not be read, or where reading stopped early (8.6). Report `incomplete` if a copy that would otherwise be `verified` names one. If no copy would be `verified`, report `incomplete` if the copy you were given names one, and still warn about any fault in it.
4. Otherwise judge the copy. Check it against parts 3 and 5 and what 8.1 asks of a log, get the author’s identity history, check every signature against part 4, and look at any other copy you hold (6.3).
5. Compare the size and digest of each file you have with the log the result is about (6.2).
6. Report one result.

| Result | When |
| --- | --- |
| `verified` | Everything needed was there, and it all passed |
| `incomplete` | Something is missing: an identity version, or a sat (step 3). Or the Original is not on Bitcoin and something is unsettled: a key no longer in use, two branches, or two identity histories that disagree |
| `invalid` | The log breaks a rule in this document |
| `unsupported` | The log uses a `method` this reader does not know |

**9.1 What goes with the result.** A reader MUST give the reason, the version it applies to, the author’s `did` and which kind of identity it is, any warnings, and for each file whether it matched, did not match, was not proven (6.2) or was missing. A missing or wrong file does not change the history’s result, but a reader MUST NOT show bytes as a version that they do not match.

**9.2 Bitcoin details.** For an Original on Bitcoin, the reader MUST also give the network, the sat, the block it read up to, the Bitcoin index it used, the number of confirmations and the holder.

**9.3 Never “latest” off Bitcoin.** Off Bitcoin, a reader MUST say that the result is for the copy it was given, because a newer entry may exist. On Bitcoin, it can say “latest as of” a block.

The result is also only for the copy of the author’s identity that was used. A reader MUST say which version that was, where it came from and when, and that a key may have been removed since.

**9.4 A buyer’s check** passes only if the result is `verified`, the sat for sale is the one whose claim won (8.5), and every inscription that counted has six confirmations. If the first entry did not name the sat, the reader MUST also have searched for other claims up to the current block, using a Bitcoin index that can list every Originals inscription. An earlier claim that it cannot check fails the check, and so does any sat that the search could not read.

If a newer identity version has removed the key, the app MUST show that before any other warning, and MUST NOT call the check passed without showing it.

The sale MUST spend the exact wallet output that was checked, and the app MUST confirm that it puts the named sat in the buyer’s wallet. The app MUST show the warnings, any missing or wrong file, who the author is, and whether the Original was ended.

**9.5 Same evidence, same result.** The result depends only on the log, files, identity histories and Bitcoin data that the reader was given. Missing evidence MUST NOT turn into `verified` or `invalid`.

## 10. Limits

A log over its limits is `invalid`. An inscription over its limit, or one that would take the log over its limits, does not count. At any other limit a reader MUST stop, and whatever it did not get counts as missing.

| What | Limit |
| --- | --- |
| One entry, in JCS form | 65,536 bytes |
| One log, with its entries in JCS form | 16 MiB |
| One Originals inscription, metadata and body together | 350,000 bytes |
| Versions of one author identity | 1,000, counted up to the version an entry names |
| One fetched file | 64 MiB |
| One bundle | 20,000 files and 512 MiB unpacked |
| One fetch | 15 seconds |

An entry is about 4,300 bytes, nearly all of it signatures. So one inscription holds about 80, or as few as 5 with a lot of metadata. A longer log takes more than one inscription, and each has to end with an entry that names the sat (8.3). An Original must therefore name its sat while its whole log still fits in one inscription, or it can never be anchored. A writer MUST warn the author well before that.

## 11. What can go wrong

| Who | What stops them | What is left |
| --- | --- | --- |
| A stranger who wants to change an Original | Every entry needs both of the author’s signatures | They can add an entry with an identity version that nobody can find. The result is then `incomplete`, which proves nothing |
| Someone who puts a real log after a different file, or a false log after a real one | The reader compares the file with the log it has checked, says first if they do not match, and shows only the file’s own bytes (6.2) | Other programs show the log block too. In a text or Markdown file a person may read a false log’s words, and a page that was signed unfinished may look different or run a stranger’s code |
| Someone who signs your file as their own Original | Nothing. The reader shows who the author is (9.1) | People must look at who signed |
| A stranger who copies the log to their own sat | Only the sat named in the log counts | Nothing |
| A stranger who fakes an earlier claim | It never counts, since it fails the signature check | If the sat was named later and the author has a website identity, a fake claim can block a sale, because nobody can tell that it is fake. Name the sat in the first entry |
| Someone who uses a famous website’s name | An app shows the website as the author’s only after checking that website itself (7.5) | Without that check, all anyone can say is “website not confirmed” |
| A website, or anyone who passes on a copy, that hides or edits things | Edits break the chain or the signatures | It can hide newer entries, so a result off Bitcoin is only for that copy |
| Someone with a stolen author key | Removing the key stops them off Bitcoin for anyone who has the newer identity history, and on Bitcoin with a Bitcoin identity | Until then they can sign. If no sat is named yet, they can name their own and anchor first. With a website identity, even a removed key can do this, and an old key that controlled the identity can start a rival history. Name the sat in the first entry, and check the website itself (7.5). With a website identity, someone with a removed key can also make new Originals in the author’s name, and those can pass a buyer’s check. The only sign is the warning in 8.4 |
| An author who sells the same Original twice | The first claim on Bitcoin wins, naming the sat in the first entry rules out a second, and otherwise a buyer’s check must search for one (9.4) | If the sat was named later, the search is only as good as the Bitcoin index |
| An author who hides an identity version, sells, then reveals it | The buyer’s check fails, and names the other sat | A buyer who goes ahead anyway can lose the Original. It cannot happen if the sat was named in the first entry |
| A seller whose sale leaves the sat behind, since a wallet output can hold many | The app confirms where the named sat ends up (9.4) | An app that skips this rule leaves the buyer with nothing |
| A seller who changes or ends the Original after the buyer checks it | The sale must spend the exact wallet output that was checked (9.4), and any new inscription on the sat uses that output up | An app that skips this rule leaves the buyer open to it |
| A holder who wants to change the Original | A change needs the author’s signatures | They can refuse to inscribe a change. With a website identity, they can also freeze it by naming an identity version that never existed. That also hurts the author and anyone who gets the sat later, and a buyer’s check then fails |
| A thief who takes the sat | They become the holder, not the author | The Original moves with the sat |
| A thief who takes a Bitcoin identity’s sat | Nothing in Originals | They can sign as the author. Keep that sat safe and apart |
| A website identity whose site disappears | A saved copy of its history still works | Without a copy, the result is `incomplete` |
| A Bitcoin index that lies | Use your own, or compare two | A single wrong index can mislead a reader |
| A replaced Bitcoin block | Six confirmations before a sale | A deeper change is very unlikely |
| Software that tricks the author into signing | The author is shown what changes before signing (4.6) | Harmful software can lie about it |
| A quantum computer | It must also break ML-DSA-44 to forge an entry for an existing identity version | It could still take sats, and add new versions to an identity, by breaking their own keys |
| A harmful file, bundle or address | The rules on fetching, display and unpacking | A signature never means a file is safe |

Checking an Original can tell a website or a Bitcoin index who is asking. What is signed can be copied, and what is on Bitcoin cannot be erased. Using one identity for many Originals links them in public.

## 12. Exact bytes

**12.1 The inscription.** An Originals inscription is an [ord](https://docs.ordinals.com/inscriptions.html) inscription with these fields and no others.

| Field | Value |
| --- | --- |
| Metaprotocol, tag 7 | `og` |
| Metadata, tag 5 | CBOR of `{"entries": [ … ]}`, the entries in order, split into pushes of at most 520 bytes |
| Body | None, or the exact file that the last entry names |
| Content type, tag 1 | That file’s `mediaType` when there is a body. Otherwise none |

A pointer, parent, delegate or content encoding makes it invalid. Any other inscription on the sat is not an Originals inscription. A reader MUST NOT treat one differently because ord calls it cursed, vindicated or a reinscription.

**12.2 CBOR.** Only maps with text keys, arrays, text, whole numbers, `true`, `false` and `null` are allowed, all of definite length and in their shortest form, with no tags, no repeated keys and nothing after the map. Member order does not matter, because the reader turns the CBOR back into JSON before it checks anything.

**12.3 Sat identifiers.** A sat is written `did:btco:` and its number, with no leading zeros and no more than 2,099,999,997,689,999. Test networks add `sig:`, `test:` or `reg:` before the number. An inscription is on a sat only if the Bitcoin index says so.

**12.4 Keys and signatures.** Each proof signs 64 bytes: the SHA-256 of the proof without `proofValue`, then the SHA-256 of the entry without `proof`, both in JCS form.

| Detail | Ed25519 | ML-DSA-44 |
| --- | --- | --- |
| Key type | Multikey | Multikey |
| Key prefix and size | `0xed01`, 32 bytes | `0x9024`, 1,312 bytes |
| Signature size | 64 bytes | 2,420 bytes |
| Written as | `z` and base58btc | `u` and base64url without padding, with unused bits zero |
| Variant | Refuse small-order points and non-canonical values | Pure ML-DSA with an empty context |

**12.5 A sat named later.** This is the third entry of “Field notes”. The second changed the file, and this one adds the sat. The three entries together are then inscribed on that sat. This file is too big to fit beside them, so someone has to keep it.

```json
{
  "versionId": "3-QmabUCgef5TjT5i3KUEFRoc5fQa3mb8tWwqyFaPXpSbhob",
  "versionTime": "2026-01-03T00:00:00Z",
  "parameters": {},
  "state": {
    "author": {
      "did": "did:webvh:QmSBDBytTt3crDikH2abC5Q3cWrMWY9TvoGr8BJGExGJPj:author.example",
      "versionId": "1-Qmbx28i7ixkLR6CQKZgamfC9RVepZoM7KCUCtBta46YniE"
    },
    "btc": "did:btco:reg:1234567890",
    "id": "did:og:QmfT4uqcLMDWouRURrrZRH8Hs6nb48L4ffvqxuGKAnHrhv",
    "name": "Field notes",
    "resource": {
      "digest": "zQmdf9zvPuv82WucP7Zwewjo6X3ZSMv6SW5chhKoJSm3jm6",
      "mediaType": "text/markdown",
      "size": 340000
    }
  },
  "proof": "… two proofs, as in the first entry"
}
```

**12.6 The log block.** After the last byte of the file comes one line feed, then these lines, each ended by one line feed, and nothing more:

1. `<!--`, only where 6.1 says a comment
2. `=====BEGIN ORIGINAL=====`
3. every entry of the log, first to last, one to a line, and at least one
4. `=====END ORIGINAL=====`
5. `-->`, only if line 1 is there

The entry lines hold only printable ASCII, and never `<`, `>` or two hyphens in a row, so nothing in them can end the comment. A writer puts any other character as a JSON escape, such as `\u003e` for `>` and `\u002d` for the second hyphen.

The last line shows whether there is a comment. From there, a reader goes back to the nearest `=====BEGIN ORIGINAL=====` line. Every line between the two markers is read as an entry, by 3.1 and 3.2. If anything else here is not so, there is no log block, and every byte is the file. Whether that media type should have a comment is judged only in 6.2.
