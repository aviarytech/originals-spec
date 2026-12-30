## Model and terminology

[[def: Original, Originals]]:
~ A logical asset with a stable identifier, a verifiable state history and exactly one resource, which can have many versions. Its content can be a photograph or a document (P4.1).

[[def: resource version, resource versions]]:
~ An exact byte sequence bound to a mediaType and cryptographic digest in verified asset history.

[[def: asset log]]:
~ The Original’s `did:og` log. It is the Original’s only history.

[[def: asset state]]:
~ The state recorded in full in each asset log entry: the Original’s name, metadata, lifecycle status, resource descriptor, aliases and editor grants, and, from its anchoring entry on, any preview of the version that an inscription carries (P9.30). It is not a DID document.

[[def: VH entry, VH entries]]:
~ An entry of an asset log: it commits a state transition, in the entry shape that VH Log uses, and is valid only under this specification’s rules (P5.5, P14.27).

[[def: checkpoint, checkpoints]]:
~ Identifies an exact verified prefix of that history.

[[def: draft, drafts]]:
~ A local, unsigned candidate change; it is never a verified resource version.

[[def: editor, editors]]:
~ An identity, other than the author, that a grant in the asset state permits to change named content of the Original by signing its own entries ([P5.15](#p5.15)).

[[def: author entry, author entries]]:
~ An entry signed by the author. Only author entries can change grants, aliases, lifecycle or parameters ([P5.16](#p5.16)).

[[def: editor entry, editor entries]]:
~ An entry signed by an editor, changing only the content its grant allows ([P5.16](#p5.16)).

[[def: anchoring entry, anchoring entries]]:
~ The signed entry that first adds a did:btco alias to the asset state, naming the anchoring sat ([P9.10](#p9.10)). The Original is anchored only once that entry is validly inscribed on that sat and confirmed there. A signed entry that is not inscribed does not anchor it ([P9.12](#p9.12)).

[[def: signer]]:
~ An identity that signs an entry: the author for an author entry, or the named editor for an editor entry.

[[def: updateKey, updateKeys]]:
~ A VH key, expressed as raw Multikey material, that may append the next entry to a log under the previous accepted entry’s rules. An asset log has none: its `updateKeys` parameter is always the empty array, reserved for a later method version, and its authorized keys come from the author DID ([P5.9](#p5.9), [P14.1](#p14.1)).

[[def: chain order]]:
~ The order of Bitcoin inscriptions on one network by block height, then transaction index in the block, then inscription index in the transaction. On one sat it is the order in which the sat’s inscriptions were made. A publication in parts takes the position of its final part ([P9.32](#p9.32)).

[[def: Originals inscription, Originals inscriptions]]:
~ An inscription whose metaprotocol field is `og` ([P9.31](#p9.31)). Every other inscription is ignored for every Original.

[[def: publication, publications]]:
~ One or more consecutive Originals inscriptions on an anchoring sat that together carry one step of an Original’s log: the anchoring publication carries the log through the anchoring entry, and each later one a single entry ([P9.32](#p9.32)).

[[def: holder]]:
~ Whoever holds the anchoring sat of an anchored Original. Holding confers no authority to change the Original, and is provisional until the anchor’s uniqueness is established ([P9.11](#p9.11), [P9.16](#p9.16)).

[[def: undecided earlier anchor, undecided earlier anchors]]:
~ An anchoring publication of an Original on a sat other than its anchor’s, earlier in chain order than the anchor, that the evidence set cannot decide because a signer’s history, a version it names or a did:btco signer’s sat is missing. While undecided, it does not displace the anchor but fails the transfer check. It can displace the anchor only if it verifies once the missing evidence is supplied and is then the earliest valid anchoring publication ([P9.16](#p9.16), [P7.22](#p7.22)).

[[def: bundle, bundles]]:
~ One file that carries an Original for a fresh reader: a ZIP archive holding its asset log through a checkpoint, the did:vh and did:webvh signer histories that log depends on, the resource bytes it includes, and a manifest that says what is complete and what is missing ([P7.1](#p7.1), [P14.10](#p14.10)). A bundle is one input of an evidence set, not the evidence set itself. Formerly called an evidence package (D23).

[[def: evidence set]]:
~ Everything a verifier is given for one verification: the copies of the log, bytes, signer DID histories, the Bitcoin network, tip and index reads. A report is a function of it alone ([P7.17](#p7.17)).

[[def: endorsed]]:
~ An accepted entry descending to a later accepted author entry, on the same branch, whose key the author DID still lists ([P7.20](#p7.20)).

[[def: witness, witnesses]]:
~ A VH witness that approves entries before they count as current. Originals asset logs do not use witnesses ([P9.8](#p9.8)); an author DID may still use its own DID method’s witnesses.

### Three authorities

Author identity is the identity making a change. Its verification method is authorized through the applicable DID verification relationship and method rules.

Log-control authority is the authority to append or modify VH history under the previous accepted entry’s rules. In plain VH it comes from updateKeys; in an asset log it comes only from the author DID and editor grants (P5.5), and `updateKeys` confers none. A log signature alone does not establish author identity.

In the baseline profile these two authorities come from one place. The author DID is the asset log’s controller, and the author signs each author entry with a verification method of that DID. One signature therefore shows both who made the change and that it may be appended.

Editing authority is narrower. The author can grant an [[ref: editor]] permission to change named content, and the editor then signs its own entries, without the author countersigning them. A grant gives no authority over grants, aliases, lifecycle, parameters, anchoring, deactivation or the author DID (P5.15–P5.18). Each entry names its [[ref: signer]], so the Original keeps its author while every change identifies who made it.

Storage and publication authority is permission to store bytes or publish a checkpoint. A host, storage adapter, wallet, inscriber or sat holder does not gain asset-editing authority merely by performing that role. One actor may hold several roles, but verifiers evaluate each role separately.

Holding is not an authority. Once an Original is anchored, its [[ref: holder]] is whoever holds the anchoring sat (P9.11). Only the author, or an editor the author has granted, signs changes, for the Original’s whole life, but on Bitcoin a change also has to be inscribed on the sat, so after a sale neither a signer nor the holder can change the Original alone (P9.12).

### Proposed rules

P2.1 An accepted [[ref: Original]] MUST have one unambiguous history identity and an exact verified [[ref: checkpoint]], reported as valid as of that checkpoint unless the Original is anchored, when its state on the anchoring sat can be current (P7.10, P7.18). An implementation MUST NOT merge divergent valid histories by choosing the latest claimed timestamp.

P2.2 A committed asset change MUST be a valid [[ref: VH entry]] under this specification (P5.5), signed by a key that the verifier confirms is an authorized verification method, at the version named in that entry, of the author or of an editor whose grant covers the change (P5.16). A key with no verified signer binding, or an editor key whose grant in the parent’s state does not cover the change, MUST NOT be treated as an authorized change.

P2.3 Every accepted state MUST preserve the association between the Original, its resource and the prior accepted checkpoint. Storage locations MUST be treated as retrieval hints, not substitutes for signed digest bindings.

### Conceptual state illustration

::: note Explanatory model
This is not a normative wire format or test vector.
:::

- Original identity → asset log checkpoint → asset state
- Application state → name, metadata, lifecycle, the resource descriptor, aliases, and editor grants
- Resource descriptor → mediaType, size, exact-byte digest
- VH entry → Original identity, parent entry, resulting application state, author identity reference, an editor reference for an editor entry, two proofs by the signer’s keys, Ed25519 and ML-DSA-44 (P5.12)
- Bundle → VH history, author identity evidence, resource bytes

The asset log’s state is the full asset state in every entry, not a delta and not a DID document (D1). The DID document for each version is derived, never stored: its `id` is the `did:og`, its `controller` is the author DID, its `alsoKnownAs` lists the aliases in the asset state, and its `#files` service is built from the resource descriptor. The asset itself is not placed in the DID document. Resource bytes are not in any state: they are files bound by the digests in their descriptors.

Sources: VH Log state model [S2]; current envelope and resource behavior [S4, S5].
