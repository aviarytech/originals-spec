# Originals specification

[Read draft 4](https://aviarytech.github.io/originals-spec/). It is an early draft: it has not run on Bitcoin, no outside security expert has reviewed it, and the Originals SDK does not support it.

An Original is a file with a signed history that anyone can check, and that can live on one Bitcoin sat. Draft 4 is the whole specification in 12 short parts and about 6,500 words. Its method value is `og:1.0-draft.4`.

## What is here

| Folder | What it holds |
| --- | --- |
| `spec/originals.md` | Draft 4, the current text, in one file |
| `spec/draft-3/` | [Draft 3](https://aviarytech.github.io/originals-spec/draft-3/), the last version of the earlier, longer specification, and its experimental additions. Draft 4 replaces it. It is kept for software and test files made for it |
| `spec/moved/` | Pages that send old addresses to where the text is now |
| `conformance/` | [Tests](conformance/README.md) for programs that check an Original by draft 4. They cover the checking rules, not writing, bundles or websites |
| `vectors/` | Test vectors for draft 3. There are none for draft 4 yet |

## Editing

The text is [Spec-Up](https://github.com/decentralized-identity/spec-up) Markdown. It renders to `docs/index.html`, and pushes to master publish it to GitHub Pages.

```sh
npm install
npm run build   # render once
npm run edit    # re-render on change
npm run vectors        # regenerate the draft 3 test vectors in vectors/
npm run vectors:check  # verify the draft 3 test vectors independently
```

In `spec/originals.md`, start a part with `## 3. The log` and a rule with `**3.1 File.**`, and refer to them as `3.1`, `part 6` or `Parts 6, 7 and 8`. The plugin in `plugins/rules.mjs` gives them anchors and links the references. The build stops when a number is out of order or a reference points at nothing.

The rules of draft 3 are written `P5.3 A verifier MUST ...` and its decisions `D2 ...`. The plugin in `plugins/originals.mjs` does the same for them.
