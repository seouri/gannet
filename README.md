# Gannet: a FHIR store on SQLite

A FHIR R4 record store in one SQLite file (`node:sqlite`, WAL), with binaries as files beside it. Resources are stored as FHIR JSON and indexed by evaluating their type's official SearchParameters (FHIRPath, via `@medplum/core`); FHIR search is SQL over that index. One process owns the file and serves it over local HTTP in the shape of Medplum's REST API, so a `MedplumClient` in another process can read and write it. It was built for [GA](https://github.com/seouri/ga-server), a personal health record app, which uses it as its record store.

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

The tests in `test/*.test.ts` (vitest) exercise the store on its own, using temporary files:

```sh
npm install && npm run typecheck && npm test
```

`npm run build` writes `dist/`. It also runs when the package is installed from git and before `npm publish`. `test/boundary.test.ts` checks that the store's files import only Node built-ins, the dependencies above, and one another.

## License

Apache-2.0. Gannet uses Medplum's packages (Apache-2.0); the FHIR definitions they include are published by HL7 (CC0).
