# Data model

The registry is data first. The app is one way to read it; `data/` is the thing itself. This page fixes the shapes,
and says why each choice was made. The JSON Schemas in `schema/` are the contract; this page is the reasoning.

## Two axes

Every species has two coordinates, and they answer different questions.

- **Where it sits in the tree** (`family`, and through it class and kingdom): what kind of thing is it, by shared
  character? This is the Linnaean classification. There are two kingdoms: **Data**, what travels on an edge of a
  dataflow graph, and **Code**, what transforms it (the inside of a node).
- **Which level it is on** (`level`): how big a whole is it? The levels form one ordered chain, each level a whole
  made of the level below and a part of the level above (a holon):

  `primitive > abstract > concrete > pattern > algorithm > node > graph`

  The first three belong to Data, the last four to Code. `node` and `graph` are provisional: defined, but holding
  no species until their kinds are agreed. A graph can itself be one node of a bigger graph, so the chain closes on
  itself at the top.

## The three shapes

```
data/
  taxonomy.json                     the tree: kingdom > class > family, each family carrying its species roster
  levels.json                       the chain of seven levels, with the provisional ones described
  species/<family>/<species>.json   one file per species
schema/
  taxonomy.schema.json
  levels.schema.json
  species.schema.json
```

### 1. The taxonomy tree (`data/taxonomy.json`)

A recursive taxon: `{ id, rank, name, character, children | species }`.

| Field | Meaning |
|---|---|
| `id` | Slug, unique among taxa and species alike (one namespace, so any id can be linked to). |
| `rank` | One of `ranks` declared at the top of the file: `kingdom`, `class`, `family`. |
| `character` | The diagnostic character: what every member has and members of sibling taxa lack. This is the Linnaean key. Reading the characters from the root down is how you identify an unknown thing. |
| `children` | Sub-taxa, each of a strictly lower rank. |
| `species` | Leaf taxa only: the roster of species ids, in display order. |

Ranks, and why only three above species. Linnaeus used kingdom, class, order, genus, species. With about 150 species,
five ranks would produce many taxa with a single child, and a rank that never discriminates is noise. Three ranks each
answer a real question:

- **kingdom**: is it a thing at rest (data) or a thing in motion (code)? One kingdom per tab of the app.
- **class**: what is the topology (for data) or what sort of thing is it (recipe, strategy, arrangement, flow)?
- **family**: what shared mechanism do the members have, so that knowing one helps with the others?

The `ranks` array is data, and the validator only requires that a child's rank comes after its parent's. Inserting
`order` between class and family later is an edit to `taxonomy.json` alone; no species file changes, because a species
only names its family.

Placement is exclusive: a species sits in exactly one family. Where a thing could sit in two places (a trie is a tree
and an association; a finite-state machine is a graph and a pattern), it is placed by its dominant character and the
other relation is carried by a cross-link.

### 2. The species (`data/species/<family>/<id>.json`)

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Slug, equals the file name. The stable handle: links, URLs and saved reader state all use it. |
| `name` | yes | The one canonical name. |
| `aliases` | yes (may be empty) | Other names for exactly this species. |
| `family` | yes | Id of its family taxon, equals the directory name. |
| `level` | yes | Position in the chain: `primitive`, `abstract` or `concrete` in the Data kingdom; `pattern` or `algorithm` in Code. |
| `tags[]` | no | Free sub-tags, lower-case slugs (`gof`, `technique`, `resilience`). Searchable; no fixed list. |
| `definition` | yes | What it is, precise enough to settle a naming dispute. |
| `diagnosis` | yes | The one property that makes it this species and not a neighbour (for a structure, its invariant). |
| `choose_when` | yes | One sentence: when this is the right pick. |
| `analogies[]` | at least 2 | `{ title, text, breaks? }`. `breaks` says where the analogy stops being true. |
| `implementations[]` | TypeScript and Python | `{ language, code, check, note? }`. `code` is shown; `check` is appended and executed by `scripts/check-snippets.ts`, never shown. |
| `specimens[]` | at least 1 | `{ system, where }`: where it lives in a well-known system. |
| `primitives[]` | yes (may be empty) | What it is built from: `{ id, role }` links a lower species; `{ term, role }` names a primitive outside the registry (a hash function, a comparison). |
| `fulfilled_by[]` | abstract types only | `{ id, role }`: the concrete structures that fulfil this contract. |
| `operations[]` | yes (may be empty) | `{ name, time, space?, note? }`: cost of the core operations. |
| `space` | no | Space of the whole. |
| `advantages[]`, `disadvantages[]` | at least 2 each | Plain sentences. |
| `often_used_with[]` | yes (may be empty) | `{ id, why }`. |
| `confused_with[]` | yes (may be empty) | `{ id, difference }`: the sentence that settles the dispute. |
| `bit_layout` | atoms only | `{ width_bits, width_note?, fields[], example }`: the bit fields from most to least significant, and one value with its exact bit pattern. |
| `doubt` | no | Set when a claim on the card could not be verified. Shown on the card and listed by the validator as `[UNVERIFIED]`. |

The five things a card must answer map as follows: concept definition = `definition` + `diagnosis`; real-world
analogies = `analogies`; implementation examples = `implementations` + `specimens`; primitives = `primitives`;
advantages and disadvantages = `advantages`, `disadvantages`, `operations`, `space`.

### 3. The chain of levels (`data/levels.json`)

An ordered list, smallest part first. Each level has `{ id, kingdom, name, plural, status, definition, made_of }`,
plus `example` (one species id, to thread an example through the chain). A `provisional` level takes no species;
it carries its own description instead: `open_question`, `describe_by`, `provisional_kinds` for the node level (a
working draft of five kinds), `recursion` for the graph level. When a provisional level is settled, its kinds
become ordinary families and species files and its `status` flips to `populated`.

## Choices and their reasons

**One file per species, directory per family.** A species is the unit of authorship, review and diff. Parallel authors
own disjoint directories, so they cannot collide; a bad draft costs one file. The file name is the id, the directory is
the family, and the validator checks that both agree with the file's content, so a misplaced file is caught.

**The roster lives in the tree, the content in the species file, and both must agree.** The family lists the species
ids it expects; each species file names its family. This is deliberate redundancy. The roster is the plan (it exists
before any species is written, which lets authors link to species that are not written yet, and fixes display order).
The files are the realisation. `validate.ts` compares the two in both directions: a roster id without a file is
"missing", a file without a roster entry is "unplaced".

**One id namespace.** Taxa and species share it. A link is just an id, in any field, across kingdoms (Dijkstra's
algorithm links the priority queue it needs). Renaming an id is a registry-wide edit, done on purpose.

**Level is a field, not a rank.** Design talk goes wrong when levels are mixed. The three Data levels:

| Level | What it is | Examples |
|---|---|---|
| `primitive` | An atom: a fixed pattern of bits the machine or language handles as one value | byte, 32-bit float, pointer |
| `abstract` | A contract: operations and their meaning, with no representation | list, map, priority queue |
| `concrete` | A layout: an arrangement in memory that fulfils a contract | array, hash table, binary heap, rope |

"Priority queue" (a contract) and "binary heap" (a layout that fulfils it) are the commonest naming collision.
Because level is orthogonal to the tree, a family can hold both a contract and its layouts, the level is a filter in
the app, and the link between two levels is a `primitives` or `confused_with` entry with a sentence. Atoms also sit
together in the tree, in the class `atoms` at the root of the Data kingdom, because they share a character
(indivisible, fixed width) and carry one more field, `bit_layout`.

In Code, `pattern` covers every named arrangement that recurs inside code (design patterns, techniques such as
recursion or two pointers, shapes of flow such as a pipeline); `algorithm` is a finite recipe with a defined input,
output and cost. What kind of pattern it is goes in `tags` and in the family.

**A contract is fulfilled by layouts, not built from them.** A stack is not made of a dynamic array; a dynamic array
is one way to keep the stack contract. So an abstract species lists its layouts in `fulfilled_by`, and `primitives`
keeps one meaning everywhere: what this thing is made of. The validator rejects a layout in a contract's
`primitives`, and anything but a concrete structure in `fulfilled_by`.

**Down and up the chain are the same link read both ways.** `primitives` and `fulfilled_by` are stored once. The app
derives the reverse directions ("used by", "fulfils") from them, so the two can never disagree.

**Every data species rests on atoms.** Following `primitives` links (and, for a contract, `fulfilled_by`) from any
card of the Data kingdom must reach an atom. The validator checks it ("unrooted" otherwise), which keeps the registry
honest about what each thing is finally made of: a binary heap is a dynamic array, which is an array, which is bytes
addressed by a pointer.

**Links carry a sentence.** `primitives[].role`, `often_used_with[].why`, `confused_with[].difference`. A bare link
says two things are related; the sentence says how, which is what a shared vocabulary needs.

**Primitives may point outside the registry.** Not every building block deserves a card (a hash function, a
comparison, a closure). `{ term, role }` names it without creating a dangling link.

**Snippets are executed, not trusted.** Every implementation has a hidden `check` that is run with the visible `code`
(Bun for TypeScript, CPython for Python). TypeScript types are stripped, not type-checked.

**No registry numbers.** A number computed from tree order would change whenever a species is inserted. The id is
the stable name. The Index view of the app does show a number on each entry ("No. 042"): it is the position in tree
order, computed when the page loads, and it is display only. It is never stored, and links and saved reader state
keep using the id.

**Reader state is separate from the registry.** "Known" marks live in the browser (`localStorage`, key
`systema.reader.v1`, exportable as JSON), keyed by species id. They are never written into `data/`.

## What the validator enforces (`bun scripts/validate.ts`)

1. `taxonomy.json`, `levels.json` and every species file match their schema.
2. Ids are unique across taxa and species; file name = `id`; directory = `family`.
3. Ranks descend; only leaf taxa carry `species`.
4. Roster and files agree in both directions (every species placed, nothing missing).
5. Every `{ id }` in `primitives`, `often_used_with`, `confused_with` resolves to a species; no self-links.
6. `level` belongs to the species' kingdom and is not provisional; implementations include TypeScript and Python.
7. Atoms: level `primitive` and `bit_layout` appear only in the `atoms` class and always there; the bit fields add
   up to the width and the example has one group of bits per field.
8. Every data species reaches an atom through its `primitives` links.
9. No em or en dash anywhere in the data.
10. Counts per kingdom and per level, and the list of species carrying `doubt`.

Exit code 0 only if there are zero errors. `--allow-missing` reports "roster id without a file", links to such ids and
unrooted structures as pending instead of errors, for use while population is in progress.
