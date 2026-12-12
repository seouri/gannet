# API

Everything below is exported from the package root (`import { ... } from 'gannet'`).

From `server.ts`:

- `serveStore(opts: ServeOptions): Promise<http.Server>` with `ServeOptions = { file; host?; port; tokenFile; maxBinaryBytes?; types?; terminology?; graphqlIntrospection?; publicBase?; metaCompartment? }`. It starts listening, then opens the token file and the database. The server's `close` also closes the database.
  - `metaCompartment`: send `meta.compartment` in responses, as Medplum does, for an app that reads it. Off by default, since R4's `Meta` has no such element.
  - `publicBase`: the absolute URL, ending in `/`, at which clients reach the store behind a proxy or tunnel; used for links, `fullUrl`s and `Location`. By default it is built from the Host header.
  - `graphqlIntrospection`: `$graphql` answers schema queries. Off by default, as in Medplum.
- `storeToken(file): string`: the token file's contents (created as above if missing).
- `JSON_LIMIT`, `DEFAULT_BINARY_LIMIT`.

From `serve.ts`: `runStore(opts)` (starts the server, handles signals and logs a single line) and `parseServeArgs(argv)`; an embedding app calls `runStore` with its own options.

From `store.ts`, for in-process use (one `Store` per file, in the owning process only):

- `new Store(file, { types?, terminology? })` (a new `file` is created readable by its owner only, 0600, and SQLite gives its `-wal` and `-shm` files the same mode; `terminology`: the built-in bundle files to seed, default `@medplum/definitions`' `TERMINOLOGY_BUNDLE_FILES`, `[]` for none; see [Terminology](terminology.md)); `close()`; `db` (the `DatabaseSync`).
- `create(resource, ifNoneExist?, id?)` (`id`: a pre-assigned id, such as the one a transaction assigns to a urn entry), `update(resource, ifMatch?)`, `delete(type, id, ifMatch?)`, `read(type, id)`, `readRow(type, id)`, `version(type, id, versionId)`, `history({ type?, id?, since?, count?, offset? })`, `find(type, query)`, `validate(resource)`.
- `search(type, query, base)` / `searchJson(...)`: a searchset Bundle (object or JSON text); if `type` is an array, it runs a system-level search across those types.
- `put(resource, { history? })`: imports a resource, keeping its given id, versionId and lastUpdated (for migrations).
- Binaries: `putBinaryStream(contentType, data, id?, replace?)`, `openBinary(id)`, `deleteBinary(id)`.
- `StoreError` (an `OperationOutcomeError` with an HTTP `status`), `INDEX_VERSION` (the on-disk index format) and `IndexFormatError` (thrown by the constructor for a file in another format: rebuild it from its source; the format has been version 5 since the concept index and built-in terminology were added, so a file from an earlier version must be rebuilt). The `meta` table's `index` row names the `@medplum/core` and `@medplum/definitions` versions the index was written with, and the store's own row revision (`rows`); if the recorded versions differ from the current ones (or none are recorded), opening the store reindexes every resource in one transaction, since the search parameters, FHIRPath or row values behind the index may have changed, and recomputes each `meta.compartment` (rewritten in place, with its current history row, when it changed). An open also builds any SQL index a newer version adds (once; about 10 s at 200k resources, about 2 minutes at 1M).

From `terminology.ts`: `findTerminology(store, type, url, version?)` (the CodeSystem, ValueSet or ConceptMap an operation uses: `url|version` honored, retired skipped, stored resources before built-ins, then ranked by content, version, date and id; if none matches, it throws 400 `<type> <url> not found`), `parentProperty(cs)`, `indexCodeSystem`, `importCodeSystem`, `dropCodeSystem`, `seedTerminology`, `isBuiltin`, `hierarchy(dir, rid, prop, code)` (the is-a walk as a recursive CTE). From `expand.ts`: `expandValueSet(store, valueSet, options)`, `inValueSet(store, url)` and `subsumedCodes(store, system, code, 'below' | 'above')` (SQL subqueries of a ValueSet's `(system, code)` membership and of the codes under or over a code, for search; they throw 400 naming a url the store does not hold, or a CodeSystem it holds only as a stub with no concepts, such as the seeded SNOMED CT and LOINC, rather than producing an empty match).

From `definitions.ts`: `loadDefinitions(types?)` (indexes the FHIR definitions for `types`, default every R4 resource type; called by `Store`), `storedTypes()`, `PATIENT_COMPARTMENT_PARAMS`. The definitions go into `@medplum/core`'s global index, so a process holds **one type set**: loading the same set again is a no-op; loading a different set throws. Every `Store` in a process uses the same `types`. The StructureDefinitions are read from `dist/r4/` in the package (`r4/` when run from source): trimmed copies of `@medplum/definitions`' files written at build time (`npm run trim`, `scripts/trim-definitions.ts`), which yield the same type schemas while using about 120 MiB less startup memory (RSS).
