# AGENTS.md

This file provides guidance to coding agents working with code in this repository.

Gannet is a FHIR R4 store in one SQLite file (`node:sqlite`), served over local HTTP in Medplum's REST shape so a `MedplumClient` can use it. User docs: `README.md` and `docs/`.

## Commands

```sh
npm run typecheck                                  # tsc, no emit (sources and tests)
npm test                                           # vitest, every test/*.test.ts (~20 s)
npx vitest run test/search.test.ts                 # one file
npx vitest run test/search.test.ts -t "canonical"  # tests whose name matches
npm run build                                      # tsc + trimmed definitions -> dist/ (what npm ships)
npm run trim                                       # trimmed definitions -> r4/ (needed to run from source; pretest runs it)
node serve.ts --file /tmp/s.db --token-file /tmp/token   # run the server from source
```

- Node >= 26. Node runs the TypeScript sources directly, so imports name `.ts` files; the build rewrites them to `.js`.
- There is no linter. CI (`.github/workflows/test.yml`) runs typecheck, test and `npm pack --dry-run`.
- `test/terminology-memory.test.ts` and `test/graphql-memory.test.ts` are slow; they measure RSS.

## Architecture

All source modules live in the repository root (there is no `src/` directory; build scripts are in `scripts/`). A request travels this way:

- `serve.ts` (the CLI) calls `serveStore` in `server.ts`.
- `server.ts` checks the bearer token, streams `Binary` bodies to files and routes everything else through `dispatch()`.
- `dispatch()` calls `Store` in `store.ts`, which holds resources, history, binaries and transactions.
- `search.ts` handles indexing and search for `Store`. `$graphql` (`graphql.ts`, `graphql-types.ts`) resolves every read and write as an internal `dispatch()` call, so it goes through the same checks as REST.
- Terminology lives in `terminology.ts` (the CodeSystem concept index, built-in terminology seeding and the CodeSystem operations), `expand.ts` (`$expand`, ValueSet `$validate-code` and the SQL behind `:in`, `:not-in`, `:above` and `:below`) and `conceptmap.ts` (`$translate`). `server.ts` maps operation names to these in `OPERATIONS`.

Ideas that span files:

- **Synchronous on purpose.** SQLite calls block, and `dispatch()` never awaits. That keeps a batch or a conditional write inside `store.transaction()` from interleaving with another request. Nested `transaction()` calls become savepoints. Keep new request paths synchronous: only Binary streaming awaits.
- **Search is SQL over index rows.** `writeIndex()` (in `search.ts`) evaluates each type's official SearchParameters (FHIRPath, through `@medplum/core`) into the `idx`, `comp`, `sortkeys` and `idx_text` tables, and every search is SQL over them. The comment at the top of `search.ts` describes the tables and the query plan. Bind every user value as a parameter; only parameter codes checked against the definitions are put into SQL text.
- **Two levels of index change.** If you change the values `writeIndex` or `fold` write, bump `rows N` in the `deps` marker in the `Store` constructor. Existing files then reindex on open, in one transaction. If you change the table layout, bump `INDEX_VERSION`; old files then fail with `IndexFormatError` and must be rebuilt. A new SQL index alone needs neither: `create index if not exists` in the constructor builds it on the next open.
- **One type set per process.** `definitions.ts` loads the R4 definitions into `@medplum/core`'s global index, trimmed to the store's `types`. Loading a different set in the same process throws. The StructureDefinitions come from `r4/` (gitignored), trimmed from `@medplum/definitions` by `npm run trim` (run by `build` and `pretest`); `test/trim-definitions.test.ts` checks `@medplum/core` builds the same type schemas from them, so a field the store needs cannot be trimmed away.
- **Built-in terminology is read-only.** It is seeded once, its rows are marked in the `builtin` table, and any write to it returns 403.

## Conventions

- **Medplum parity is the baseline.** Behavior and error texts copy Medplum 5.2.14; comments mark copied texts as "Medplum's text". Where the store deliberately differs (usually to follow R4), add a bullet to `docs/medplum-differences.md`. The project's rule: unsupported input is a 400 OperationOutcome naming what was refused, never a silently wrong answer.
- **Ported code keeps its attribution.** Files ported from Medplum keep the SPDX copyright header and a "Ported from Medplum 5.2.14 …" line naming the source files.
- **`shortcut:` comments are deliberate limits.** Each names its limit and when to upgrade it.
- **`test/boundary.test.ts` enforces two rules:**
  - Source files may import only Node built-ins, the declared dependencies and each other.
  - No file except `README.md` and `docs/` may name the application that uses the store.
- **Commit messages** use a `type(scope): ...` prefix (`fix(store):`, `feat(store):`, `docs:`, `ci:`, `test:`).

## Release

1. `npm version <x.y.z> -m "release: %s"` commits the bump and tags `v<x.y.z>`. Then run `git push --follow-tags` and wait for CI to pass. If CI fails, fix it, then move the tag to the fixed commit (`git tag -f -a v<x.y.z> -m "release: <x.y.z>" && git push -f origin v<x.y.z>`) before publishing: the tag must point at the commit npm ships.
2. `npm publish` (its `prepare` script builds `dist/`). Publishing is approved with the maintainer's passkey, not a one-time code: npm prints an npmjs.com URL, and the maintainer opens it and approves with the passkey. Don't pass `--otp`. npm waits for the approval only in an interactive terminal; without one (an agent's shell, `!` in Claude Code), it exits at once with `EOTP`. So ask the user to run `npm publish` in a terminal tab of their own and approve it there.
3. Check with `npm view gannet version`. The registry answers the publish with 202 and can take a minute to show the new version; wait and check again rather than publishing a second time (that fails with 409 `Cannot publish over previously staged version`).
4. Create the GitHub release: `gh release create v<x.y.z> --title v<x.y.z> --verify-tag --notes "..."`, with notes from `git log v<previous>..v<x.y.z>`. The notes must say if the version reindexes on open (`rows N`, `MEDPLUM_VERSION` or `DEFINITIONS_VERSION` changed), builds a new SQL index on first open (a new `create index` in the `Store` constructor), or needs a rebuild (`INDEX_VERSION` bumped): README.md promises this. The release is not complete until this step is done: every version on npm (except pre-releases such as `0.0.0-stage`) has a tag and a GitHub release (`gh release list` against `npm view gannet versions`), and `npm view gannet@<x.y.z> gitHead` is the tag's commit (`git rev-parse v<x.y.z>^{commit}`).
