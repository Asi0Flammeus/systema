# Flow: from a draft to the published app

One species travels this river. Edges are labelled with the data type that flows on them. Each node says what kind
of worker does it: a script (deterministic code), an agent (a language-model session), or a human.

```mermaid
flowchart TD
  T[("data/taxonomy.json<br/>tree + roster")]
  S[("schema/*.schema.json")]
  A["author one family<br/><i>agent or human</i>"]
  D[("data/species/&lt;family&gt;/&lt;id&gt;.json<br/>draft species")]
  V{"validate.ts<br/><i>script</i>"}
  C{"check-snippets.ts<br/><i>script</i>"}
  F["fix links and content<br/><i>editor: agent or human</i>"]
  B["build.ts<br/><i>script</i>"]
  O[("dist/<br/>one self-contained page, manifest, icons, service worker")]
  L["look at it on a wide and a narrow screen<br/><i>editor</i>"]
  G[("git commit")]
  P["publish dist/ on any static host<br/><i>maintainer</i>"]
  R(["a reader uses the registry<br/><i>human</i>"])
  N["new species or correction<br/><i>human</i>"]

  T -- "roster: family id + species ids" --> A
  S -- "species schema" --> A
  A -- "species JSON" --> D
  D -- "all species files" --> V
  T -- "tree" --> V
  S -- "schemas" --> V
  V -- "errors: schema, broken link, missing, unplaced, unrooted" --> F
  F -- "corrected species JSON" --> D
  V -- "valid registry" --> C
  C -- "failing snippet + stderr" --> F
  C -- "valid registry, snippets run" --> B
  B -- "registry bundle inlined in HTML" --> O
  O -- "page" --> L
  L -- "layout or content defect" --> F
  L -- "accepted build" --> G
  G -- "dist directory" --> P
  P -- "URL" --> R
  R -- "a name that is wrong, missing or disputed" --> N
  N -- "roster edit" --> T
```

## The nodes, one line each

| Node | Kind | In | Out | Verb |
|---|---|---|---|---|
| author one family | agent or human | roster + schema | species JSON files in its own directory | write |
| `scripts/validate.ts` | script | tree, schemas, all species files | valid registry, or a list of errors | validate |
| `scripts/check-snippets.ts` | script | every `code` + `check` | pass, or the failing snippet and its stderr | execute |
| fix | editor | errors | corrected species files | repair |
| `scripts/build.ts` | script | valid registry + `src/` | `dist/`: `index.html`, manifest, icons, `sw.js` | bundle |
| look | editor | page in a browser, wide and narrow | accepted build, or a defect | inspect |
| publish | maintainer | `dist/` | a URL | publish |
| read | human | URL | a disputed or missing name | judge |

## Rules of the river

- Nothing reaches `build.ts` that `validate.ts` rejected: the build runs the same checks first and stops on any error.
- Authors write only inside `data/species/<their families>/`. The tree and the schemas have one owner (the editor).
- The loop closes through the roster: a new species starts as one id added to a family in `taxonomy.json`, which the
  validator then reports as missing until its file exists.
- Rollback is unpublishing the page; `dist/` is rebuilt from `data/` at any commit.

## Commands

```
bun scripts/validate.ts            # schema, ids, links, placement, atoms, counts
bun scripts/check-snippets.ts      # run every TypeScript and Python snippet with its check
bun scripts/build.ts               # validate, then write dist/ (page, manifest, icons, service worker)
bun scripts/serve.ts               # local preview of dist/ under a sub-path (PORT picks the port)
```
