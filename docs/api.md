# API

Everything below is exported from the package root (`import { ... } from 'gannet'`).

From `server.ts`:

- `serveStore(opts: ServeOptions): Promise<http.Server>` with `ServeOptions = { file; host?; port; tokenFile; maxBinaryBytes?; types?; terminology?; graphqlIntrospection?; publicBase?; metaCompartment? }` (`metaCompartment`: send `meta.compartment` in responses, as Medplum does, for an app that reads it; off by default, since R4's `Meta` has no such element; `publicBase`: the absolute URL ending in `/` that clients reach the store at, behind a proxy or tunnel, used for links, `fullUrl`s and `Location`; default: built from the Host header) (`graphqlIntrospection`: `$graphql` answers schema queries; off by default, as Medplum). Listens, then opens the token file and the database; the server's `close` closes the database.
- `storeToken(file): string`: the token file's contents (created as above if missing).
- `JSON_LIMIT`, `DEFAULT_BINARY_LIMIT`.

From `serve.ts`: `runStore(opts)` (serve, handle signals, log one line) and `parseServeArgs(argv)`; an embedding app calls `runStore` with its own options.

From `store.ts`, for in-process use (one `Store` per file, in the owning process only):

- `new Store(file, { types?, terminology? })` (`terminology`: the built-in bundle files to seed, default `@medplum/definitions`' `TERMINOLOGY_BUNDLE_FILES`, `[]` none; see [Terminology](terminology.md)); `close()`; `db` (the `DatabaseSync`).
- `create(resource, ifNoneExist?, id?)` (`id`: a pre-assigned id, as a transaction gives a urn entry), `update(resource, ifMatch?)`, `delete(type, id, ifMatch?)`, `read(type, id)`, `readRow(type, id)`, `version(type, id, versionId)`, `history({ type?, id?, since?, count?, offset? })`, `find(type, query)`, `validate(resource)`.
- `search(type, query, base)` / `searchJson(...)`: a searchset Bundle (object or JSON text); `type` an array of types: a system-level search across them.
- `put(resource, { history? })`: import keeping the given id, versionId and lastUpdated (for migrations).
- Binaries: `putBinaryStream(contentType, data, id?, replace?)`, `openBinary(id)`, `deleteBinary(id)`.
- `StoreError` (an `OperationOutcomeError` with an HTTP `status`), `INDEX_VERSION` (the on-disk index format) and `IndexFormatError` (thrown by the constructor for a file in another format: rebuild it from its source; the format is 5 since the concept index and built-in terminology, so a file from an earlier version must be rebuilt). The `meta` table's `index` row names the `@medplum/core` and `@medplum/definitions` versions the index was written with, and the store's own row revision (`rows`); on open, other versions (or none recorded) reindex every resource in one transaction, since the search parameters, FHIRPath or row values behind the index may have changed, and recompute each `meta.compartment` (rewritten in place, with its current history row, when it changed). An open also builds any SQL index a newer version adds (once; about 10 s at 200k resources, about 2 minutes at 1M).

From `terminology.ts`: `findTerminology(store, type, url, version?)` (the CodeSystem, ValueSet or ConceptMap an operation uses: `url|version` honoured, retired skipped, stored before built-in, then content, version, date, id; else 400 `<type> <url> not found`), `parentProperty(cs)`, `indexCodeSystem`, `importCodeSystem`, `dropCodeSystem`, `seedTerminology`, `isBuiltin`, `hierarchy(dir, rid, prop, code)` (the is-a walk as a recursive CTE). From `expand.ts`: `expandValueSet(store, valueSet, options)`, `inValueSet(store, url)` and `subsumedCodes(store, system, code, 'below' | 'above')` (SQL subqueries of a ValueSet's `(system, code)` membership and of the codes under or over a code, for search; 400 naming a url the store does not hold, or a CodeSystem it holds only as a stub with no concepts, such as the seeded SNOMED CT and LOINC: never an empty match).

From `definitions.ts`: `loadDefinitions(types?)` (indexes the FHIR definitions for `types`, default every R4 resource type; called by `Store`), `storedTypes()`, `PATIENT_COMPARTMENT_PARAMS`. The definitions go into `@medplum/core`'s global index, so a process holds **one type set**: loading again with the same set is a no-op, with another set it throws. Every `Store` in a process uses the same `types`. The StructureDefinitions are read from `dist/r4/` in the package (`r4/` when run from source): trimmed copies of `@medplum/definitions`' files written at build time (`npm run trim`, `scripts/trim-definitions.ts`), the same type schemas in about 120 MiB less startup memory (RSS).
