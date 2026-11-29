# Systema

A registry of programming concepts, classified the way Linnaeus classified living species: data structures,
algorithms and code patterns, each with one name, one definition and a place in a tree. The point is a shared,
precise vocabulary: when two people say "priority queue" or "adapter", they should mean the same thing.

It is a static web app (one HTML page, no server) built from plain JSON files. It can be installed like an app and
then reads fully offline.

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
species, and the Index, a numbered list of every species with a one-screen page per entry. All four are read on the
same device: two screens joined by a hinge on a wide display, one screen on a narrow one, a shell in the colour of
the kingdom on the screen (green for Data, red for Code), and a row of keys underneath. On an Index page, swipe, the
arrow keys or the two arrow keys under the screen move to the previous or next entry, the kingdom, level and
"Not yet known" filters and the search narrow the list, and "Full details" opens the full card on the same screens,
where swipe and the keys still move between entries and "Back to page" returns to the entry being read.

## Use it

Requires [Bun](https://bun.sh) and, for the snippet checks, Python 3.

```
bun scripts/validate.ts          # schema, unique ids, links, placement in the tree, levels, counts
bun scripts/check-snippets.ts    # run every TypeScript and Python snippet with its hidden check
bun scripts/build.ts             # validate, then write dist/ (--out <dir> writes elsewhere)
bun scripts/serve.ts             # local preview (set PORT to choose the port)
```

`dist/` holds `index.html`, which is self-contained (data, styles, script and fonts are inline) and can be opened
from disk, plus what makes the app installable: `manifest.webmanifest`, the icons (drawn by `scripts/icons.ts`, no
image file is kept in the repository) and `sw.js`, a service worker that keeps the whole app for offline reading.
Its cache is named after a hash of the build, so a new build replaces the old one on the next visit. Every address
is relative: drop the directory on any static host, at any path. Installing needs HTTPS (or localhost).

The `Dockerfile` builds the same site with Bun and leaves it in `/app/dist/client`; nothing runs from the image.

## Layout

```
data/taxonomy.json                     the tree: kingdom > class > family, with the roster of species ids
data/levels.json                       the chain of levels
data/species/<family>/<species>.json   one file per species
schema/                                JSON Schemas for the three shapes
scripts/                               validate, check snippets, draw icons, build, serve
src/                                   the app: template, styles, script, service worker, title in config.json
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
