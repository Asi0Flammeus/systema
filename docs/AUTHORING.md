# Authoring a species

Read this, then `schema/species.schema.json` (the contract), then the model card
`data/species/heaps/binary-heap.json`. `data/taxonomy.json` holds every family, its diagnostic character, and the
roster of every species id in the registry: link only to ids on a roster.

## Where to write

One file per species: `data/species/<family-id>/<species-id>.json`. The file name is the `id`, the directory is the
`family`. Write only inside the families you were given. Do not edit the taxonomy, the schemas, the scripts, or
another family's files. If a roster looks wrong to you (a species misplaced, a better id), write the species as
assigned and say so in your final report.

## Content rules

The reader is a developer building a precise shared vocabulary. Every sentence must carry information.

- **English. No em dash and no en dash anywhere** (use a comma, a colon, parentheses or a plain hyphen). ASCII quotes.
- **definition**: what it is, 1 to 3 sentences, precise enough to settle a naming dispute. No history, no praise.
- **diagnosis**: the one property that separates it from its nearest neighbours. For a structure, its invariant.
- **choose_when**: one sentence naming the concrete situation where it is the right pick.
- **analogies**: 2 or 3, from the physical or everyday world, each mapping parts onto parts (not "it is like a box").
  Fill `breaks` (where the analogy stops being true) whenever there is a real limit.
- **implementations**: one `typescript` and one `python` entry, in that order.
  - `code` is shown on a phone: at most about 45 lines, lines at most 78 characters, 2-space indent in TypeScript,
    4 in Python, no tabs. Self-contained, standard library only, no I/O, no network, no sleeping more than 50 ms.
    Show the mechanism itself. When the standard library already ships the species, show that use and the core of
    the mechanism (as the model card does for Python). Minimal comments, only where the code cannot say it.
  - `check` is never shown. It is appended after `code` and the whole is executed (`bun run`, `python3`), so it can
    use every name `code` defines. It must throw or raise when the code is wrong, and finish in under a second.
    In TypeScript use `if (...) throw new Error(...)`, not `console.assert`. Top-level `await` is allowed.
  - Types are stripped, not checked: still write TypeScript that would pass `tsc --strict`.
- **specimens**: 1 to 4 places it lives in a well-known system (a language runtime, a database, a kernel, a
  framework, a protocol), with the specific location or name. Only what you are sure of.
- **primitives**: what it is built from, the way down the chain. `{ "id", "role" }` for a species on a roster,
  `{ "term", "role" }` for a building block outside the registry (hash function, comparison, closure). In the Data
  kingdom every card must rest on an atom (the `atoms` class: bit, byte, integers, floats, boolean, code unit, code
  point, enum tag, pointer, null, unit) by following `id` links, so link the atom or a lower structure by id
  rather than naming it as a `term`. Only the `bit` card may have none.
- **fulfilled_by** (abstract types only): the concrete structures that fulfil the contract, `{ "id", "role" }`.
  A layout is not what a contract is built from, so it goes here and never in `primitives`: a stack is fulfilled by
  a dynamic array, it is not made of one.
- **operations**: the core operations with time (and `space` when an operation needs extra). Put average versus
  worst, or "amortized", in `note`. Leave it `[]` for a pattern where complexity does not apply. Fill top-level
  `space` when it applies.
- **advantages**, **disadvantages**: 2 to 5 each, specific and falsifiable ("O(n) to find an arbitrary element"),
  never generic ("easy to use", "can be complex").
- **often_used_with**, **confused_with**: links by id, each with its sentence. `confused_with[].difference` is the
  sentence that ends the argument. Aim for at least one `confused_with` per species when a real confusion exists;
  cross-kingdom links are welcome (an algorithm to the structure it needs).
- **level**: the position in the chain `primitive > abstract > concrete > pattern > algorithm > node > graph`.
  Data kingdom: `primitive` (an atom, a fixed pattern of bits handled as one value; only in the `atoms` class),
  `abstract` (a contract: operations and their meaning, no representation; list, map, stack), `concrete` (a layout
  that fulfils a contract; array, rope, hash table). Code kingdom: `pattern` (a design pattern, a technique, a
  shape of flow) or `algorithm` (a recipe with input, output and cost). `node` and `graph` take no species yet.
- **tags** (optional): free lower-case slugs for what cuts across families (`gof`, `technique`, `resilience`,
  `probabilistic`, `immutable`). Searchable in the app.
- **bit_layout** (atoms only, required there): `width_bits`, the `fields` from the most significant bit to the
  least (their `bits` add up to `width_bits`), and one `example` whose `bits` string has one space-separated group
  per field. Use `width_note` for the other widths the species comes in. Model card for an atom:
  `data/species/numeric-atoms/float32.json`.
- **doubt**: if you could not verify a claim on the card (a complexity bound, a specimen), keep the card and state
  the doubt here in one sentence. Never guess silently.

## Before you finish

From the repository root:

```
bun scripts/validate.ts --allow-missing     # must show no ERROR line for your files
bun scripts/check-snippets.ts <family-id> [<family-id> ...]   # must report failed: 0 and no STYLE line
nodash data/species/<family-id>/*.json      # must exit 0
```

Fix what they report, then stop. Do not run anything else, and do not commit.
