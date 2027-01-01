// Shorthand for the cases that ask a program to write something.
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8 } from '../lib/make.mjs';

export const text = utf8('Harbor at dawn');
/** What a program needs to sign as `author`: the identity, its history, and the seeds of its two keys. They are worth nothing. */
export const account = (a) => ({ did: a.did, versionId: a.versionId, history: a.kind === 'website' ? a.log() : null, keys: a.signers.map((k) => ({ id: a.id(k), type: k.pq ? 'ML-DSA-44' : 'Ed25519', seed: sha256(utf8(`originals-spec test vector seed: ${k.label}`)) })) });
/** A wallet: a list of outputs, each with the sats it holds. */
export const wallet = (...outputs) => ({ outputs });
