# Systema

A registry of programming concepts, classified the way Linnaeus classified living species: data structures,
algorithms and code patterns, each with one name, one definition and a place in a tree. The point is a shared,
precise vocabulary: when two people say "priority queue" or "adapter", they should mean the same thing.

It is a static web app (one HTML file, no server) built from plain JSON files.

## What is in it

Two kingdoms:

- **Data**: what travels on an edge of a dataflow graph. Atoms (bit, byte, integers, floats, pointer), contracts
  (list, map, priority queue) and layouts (array, hash table, B-tree, Bloom filter).
- **Code**: what transforms data, the inside of a node. Patterns (the 23 Gang of Four patterns, techniques such as
  dynamic programming, flow and resilience patterns) and algorithms (sorting, searching, graph and string algorithms).

One chain of levels runs across both, each level a whole made of the one below and a part of the one above:

```
primitive > abstract > concrete > pattern > algorithm > node > graph
```

The node and graph levels are provisional: defined, not yet populated.

Every species card answers the same questions:

- what it is (a definition precise enough to settle a naming dispute) and what tells it apart from its neighbours,
- when to choose it,
- real-world analogies, and where each analogy breaks,
- an implementation in TypeScript and in Python, and where it lives in well-known systems,
- what it is built from (down the chain) and what is built on it (up the chain),
- the cost of its core operations, its advantages and disadvantages,
- what it is often used with, and what it is confused with.

Atoms also show their bit layout.

The app reads the registry four ways: the Chain (the levels), the Data and Code trees with the full card of each
species, and the Index, a numbered list of every species with a one-screen page per entry. On an Index page, swipe,
the arrow keys or the two keys under the screen move to the previous or next entry, the kingdom, level and
"Not yet known" filters and the search narrow the list, and "Full details" opens the full card and comes back to the
same entry. A wide screen shows the list and the page side by side; a narrow one shows one at a time.

## Use it

Requires [Bun](https://bun.sh) and, for the snippet checks, Python 3.

```
bun scripts/validate.ts          # schema, unique ids, links, placement in the tree, levels, counts
bun scripts/check-snippets.ts    # run every TypeScript and Python snippet with its hidden check
bun scripts/build.ts             # validate, then write dist/index.html
bun scripts/serve.ts             # local preview (set PORT to choose the port)
```

`dist/index.html` is self-contained (data, styles, script and fonts are inline), so it can be opened from disk or
dropped on any static host, at any path.

## Layout

```
data/taxonomy.json                     the tree: kingdom > class > family, with the roster of species ids
data/levels.json                       the chain of levels
data/species/<family>/<species>.json   one file per species
schema/                                JSON Schemas for the three shapes
scripts/                               validate, check snippets, build, serve
src/                                   the app: template, styles, script, title in config.json
docs/DATA-MODEL.md                     the data model and the reasons behind it
docs/FLOW.md                           how a species goes from a draft to the published app
docs/AUTHORING.md                      how to write a species card
```

## Add or correct a species

1. Add its id to a family's roster in `data/taxonomy.json` (the validator now reports it as missing).
2. Write `data/species/<family>/<id>.json` following `docs/AUTHORING.md`.
3. Run the three commands above until they pass.

Corrections are welcome: the registry is only useful if its definitions are right.

## Licence

Code and content: MIT, see `LICENSE`. The display typeface is IM Fell English by Igino Marini, embedded as a subset
under the SIL Open Font License (`src/fonts/OFL.txt`).
