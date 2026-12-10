# Gannet: a FHIR store on SQLite

A FHIR R4 record store in one SQLite file (`node:sqlite`, WAL), with binaries as files beside it. Resources stay FHIR JSON, indexed by evaluating their type's official SearchParameters (FHIRPath, via `@medplum/core`); FHIR search is SQL over that index. One process owns the file and serves it over local HTTP in Medplum's REST shape, so a `MedplumClient` in another process can read and write it. Built for [GA](https://github.com/seouri/ga-server), a personal health record, and used there as its record store.

```sh
npm install gannet
npx gannet --file store.db --token-file token
```

```js
import { serveStore, storeToken } from 'gannet';
```

Requires Node >= 26 (`node:sqlite`). Depends only on `@medplum/core`, `@medplum/definitions`, `@medplum/fhirtypes` (5.2.14) and `graphql` (17.0.2); no native modules.

## Docs

- [Running gannet](docs/cli.md): command-line options
- [API](docs/api.md): the exported functions and `Store`
- [HTTP surface](docs/http.md): routes, operations and search
- [Terminology](docs/terminology.md): CodeSystems, ValueSets, ConceptMaps
- [Deliberate differences from Medplum](docs/medplum-differences.md)
- [Not supported](docs/not-supported.md)

## Development

`test/*.test.ts` (vitest) test the store alone, against temp files:

```sh
npm install && npm run typecheck && npm test
```

`npm run build` writes `dist/` (also run on install from git and before `npm publish`). `test/boundary.test.ts` keeps the store's imports to Node built-ins, the dependencies above and each other.

## License

Apache-2.0. Uses Medplum's packages (Apache-2.0); the FHIR definitions they ship are HL7's (CC0).
