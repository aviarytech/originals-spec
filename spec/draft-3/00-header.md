Originals Protocol
==================

**Specification Status:** [[badge: Editor’s Draft 0.1]]

**Replaced:** This is draft 3, the last version of the earlier, longer specification. [Draft 4](../index.html) replaces it. The text below is unchanged and kept for software and test files made for it.

**Date:** 21 November 2026 · Review draft · Protocol and SDK design

**Latest Draft:**
  [https://aviarytech.github.io/originals-spec](https://aviarytech.github.io/originals-spec)

Depends On:
~ [VH-Log](https://swcurran.github.io/VH-Log/next/), the Verifiable History Log mechanism ([source](https://github.com/swcurran/VH-Log))

Defines:
~ `did:og`, the Originals DID method: each Original is a `did:og:<SCID>` whose log format is defined here, with the entry shape of VH Log and did:vh

Profiles:
~ [did:webvh](https://github.com/decentralized-identity/didwebvh), for an Original’s web alias and for author DIDs
~ did:btco, for an anchored Original’s Bitcoin alias and for author DIDs
~ [did:vh](https://identity.foundation/didvh/), the standalone method derived from did:webvh, for author and editor DIDs only

Related Specifications:
~ [Experimental did:webvh on VH-Log](https://github.com/decentralized-identity/didwebvh/pull/302)
~ [Experimental additions](additions/index.html): signer sets, parent Originals, scoped grants and read authorization, which are not part of `did:og` 1.0

Editors:
~ Brian Richter ([Aviary Tech](https://aviary.tech))

Participate:
~ [GitHub repo](https://github.com/aviarytech/originals-spec)
~ [File an issue](https://github.com/aviarytech/originals-spec/issues)
~ [Commit history](https://github.com/aviarytech/originals-spec/commits/master)
~ [Security review report](security-review.html) (12–13 October 2026, of an earlier draft)

------------------------------------

Originals preserves the identifiable, signed history of one digital resource, such as a photograph or a document, and its versions, and lets its author create, edit, verify and publish it. That history is built on Verifiable History (VH).

Each signer signs the VH entry twice, with an Ed25519 key and an ML-DSA-44 post-quantum key both bound to their own DID: the author, or an editor the author has granted. A verifier requires both signatures, so the history stays authentic if either algorithm is broken (D26). Asset logs have no witnesses: off Bitcoin an Original’s ordering is claimed only, and anchoring it on Bitcoin orders its entries on the anchoring sat and gives it a provisional holder. The anchoring sat carries the complete log, so Bitcoin supplies the publication and anchoring evidence, and the history of every did:btco signer, which is on its own sat; verifying a did:vh or did:webvh signer also requires its resolved DID log, as separate evidence that is not inscribed, checked at the version each entry names (P9.18, P9.33). Each inscription’s body is, as its entry signs, a small preview of the Original’s resource at that version, the version itself, or nothing, so the sat shows the current version or its preview; versions not inscribed in full are not needed for the log to verify. Bitcoin alone does not prove that no competing anchor exists on another sat; an index of Originals inscriptions can show that none exists through a given block.

This is a protocol and SDK design for review, not a finalized standard or an implementation. Each Original is a `did:og`, its own DID method, whose log format section 14 defines; the method value is `og:1.0-draft.3` (P14.1). Numbered rules such as [P5.3](#p5.3) are proposed requirements; [D1](#d1)–[D28](#d28) record decisions, taken and open.
