# Gannet: a FHIR server in one SQLite file

[![npm](https://img.shields.io/npm/v/gannet)](https://www.npmjs.com/package/gannet)
[![test](https://github.com/seouri/gannet/actions/workflows/test.yml/badge.svg)](https://github.com/seouri/gannet/actions/workflows/test.yml)
[![license](https://img.shields.io/npm/l/gannet)](LICENSE)

Gannet is an embedded FHIR R4 server and record store. It keeps all records in one SQLite file and serves them over local HTTP with the standard FHIR R4 REST API (base URL `http://127.0.0.1:8120/fhir/R4/`), so any FHIR client that speaks JSON and sends a bearer token can use it, with no database server to run. It needs Node >= 26 and has no native modules.

Use it when one app needs a local FHIR store: a personal health record, a desktop or single-user app, tests, or a prototype that will later move to a full FHIR server.

Look elsewhere (a full FHIR server) if you need:
- more than one process writing to the same store;
- per-user access control, OAuth or SMART on FHIR;
- a server exposed directly to a network;
- XML, FHIR versions other than R4, or profile validation.

## Quick start

```sh
npm install gannet
npx gannet --file store.db --token-file token
```

The first start creates `store.db` and a random bearer token in `token`. The server prints `FHIR store on …` once the store is open; requests sent while it opens wait for it. Every request needs the token:

```sh
TOKEN=$(cat token)
curl -X POST http://127.0.0.1:8120/fhir/R4/Patient \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/fhir+json' \
  -d '{"resourceType":"Patient","name":[{"family":"Doe","given":["Jane"]}]}'
curl "http://127.0.0.1:8120/fhir/R4/Patient?name=jane" -H "Authorization: Bearer $TOKEN"
```

`MedplumClient` from `@medplum/core` (tested with 5.2.14) also works, because Gannet follows Medplum's choices where FHIR leaves them open (Gannet is independent of Medplum and not affiliated with it). Give it `baseUrl: 'http://127.0.0.1:8120/'` (without `fhir/R4/`) and `storage: new ClientStorage(new MemoryStorage())` (without it, Node 26 warns that `localStorage` is not available), then call `setAccessToken` with the token; see [Differences from Medplum](docs/medplum-differences.md).

An app can also start the server itself (`serveStore`) or use the store in-process (`Store`); see [API](docs/api.md).

## Features

- Create, read, update, patch and delete, with versions, `If-Match`, conditional writes and history.
- Search: every parameter type except special, with prefixes, modifiers, chains and `_has`, composites, `_include` and `_revinclude`, `_filter`, sorting and paging.
- Batch and transaction bundles.
- `Patient/$everything`, `$validate` and `$graphql`.
- Terminology: `$lookup`, `$validate-code`, `$subsumes`, `$expand`, `$translate` and `$import`, plus `:in`, `:not-in`, `:above` and `:below` in search, with about 2,450 CodeSystems and ValueSets built in, nearly all from HL7.
- Binary uploads and downloads streamed to files beside the database.
- JSON only. Unsupported input gets a 400 OperationOutcome that names it, never a silently wrong answer; see [Not supported](docs/not-supported.md).
- Tested with the AEGIS Touchstone FHIR4-0-1-Basic suite (JSON): in the last run, 833 of 1,056 tests passed ([details](docs/not-supported.md)).

How it works: each resource is stored as FHIR JSON and indexed by evaluating its type's official SearchParameters (FHIRPath), and every search runs as SQL over that index. One process serves one store file, and database work runs one request at a time (Binary bodies stream alongside), so one long request delays the others.

Performance, measured for version 0.3.0 with 1 million resources on an M1 MacBook Air: most searches take milliseconds, a sort by a parameter other than a date, `_id` or `_lastUpdated` takes 2–4 seconds ([why](docs/not-supported.md)), and single creates run at about 380 per second.

## Your data

- **Security.** The server listens on `127.0.0.1` by default, speaks plain HTTP and accepts one shared bearer token; only `GET /healthz` needs no token. It has no user accounts or TLS. Don't expose it to a network; if remote clients must reach it, put it behind a TLS proxy and treat the token as a password. Files the store creates (the database and its `-wal` and `-shm` files, the token and Binaries) are readable by your user only (0600); a database file that already exists keeps its permissions, so for a store created by version 0.4.1 or earlier, run `chmod 600 store.db*` once (the database and its `-wal` and `-shm` files; no restart needed).
- **Backups.** While the server runs, take a snapshot with SQLite's `VACUUM INTO` from a second connection, then copy the `binary/` folder (after the snapshot, so every Binary written before it has its file; one deleted during the copy may be missing):

  ```sh
  (umask 077; node -e 'const db = new (require("node:sqlite").DatabaseSync)(process.argv[1], { readOnly: true }); db.exec("pragma busy_timeout=5000"); db.prepare("VACUUM INTO ?").run(process.argv[2]); db.close()' store.db backup.db)
  ```

  Or stop the server (SIGTERM or SIGINT closes the database cleanly; an app that embeds it calls `close()`) and copy the store file and `binary/`. Don't copy the file with `cp` while the server runs: the copy may miss recent writes or be unreadable. After a crash, a `-wal` file is left beside the store file: copy it too, or start and stop the server once first. Every store in a directory shares that directory's `binary/` folder, so give each store its own directory.
- **One store per file.** Only one process should run a `Store` (or the server) on a store file; nothing prevents a second one. A plain SQLite connection that runs no writes, such as the backup above, is fine.
- **Upgrades.** Gannet is pre-1.0: a minor version may change the API. An upgrade can make the first open slow in two ways:
  - When a version adds a SQL index, the first open builds it (about 2 minutes at 1 million resources).
  - When a version changes what the index holds, or updates the FHIRPath engine or FHIR definitions it uses, the first open reindexes every resource in one transaction. Expect it to take longer than an index build (not yet measured at 1 million resources).

  A change to the index's table layout is rarer: opening an old file then fails with `IndexFormatError`. Before such an upgrade, back up, export your records with the old version (each resource and its history, plus Binaries), then import them into a new file with the new version's `Store.put(resource, { history })` (it keeps ids, versionIds, lastUpdated and earlier versions; deletions are not carried over) and `putBinaryStream(contentType, data, id)`. Skip built-in terminology: the new file seeds its own. Release notes say when an upgrade reindexes, builds an index or needs a rebuild.

## Docs

- [Running gannet](docs/cli.md): command-line options
- [API](docs/api.md): the exported functions and `Store`
- [HTTP surface](docs/http.md): routes, operations and search
- [Terminology](docs/terminology.md): CodeSystems, ValueSets, ConceptMaps
- [Differences from Medplum](docs/medplum-differences.md): for apps that use `MedplumClient` or move between the two
- [Not supported](docs/not-supported.md)
- [Releases](https://github.com/seouri/gannet/releases): what changed in each version
- [Security policy](SECURITY.md): how to report a vulnerability

## Development

```sh
npm install && npm run typecheck && npm test
```

The tests (vitest) run the store on temporary files. To run the server from a checkout, run `npm run trim` once (it writes the trimmed FHIR definitions to `r4/`), then `node serve.ts --file store.db --token-file token`. `npm run build` writes `dist/`; it also runs when the package is installed from git and before `npm publish`. See [AGENTS.md](AGENTS.md) for the architecture and conventions.

## Background

Gannet was built as the record store of [GA](https://github.com/seouri/ga-server), a personal health record app.

## License

Apache-2.0. Gannet uses Medplum's packages (Apache-2.0); the FHIR definitions they include are published by HL7 (CC0).
