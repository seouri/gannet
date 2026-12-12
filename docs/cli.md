# Running gannet

## Requirements

- Node >= 26 (`node:sqlite`). The source is TypeScript, which Node runs directly in a checkout. The package ships the JavaScript and type declarations produced by `npm run build` (tsc), because Node does not run TypeScript from `node_modules`.
- `@medplum/core` 5.2.14, `@medplum/definitions` 5.2.14, `@medplum/fhirtypes` 5.2.14 (types only), `graphql` 17.0.2 (`$graphql`, Medplum's version). Tests: `vitest` 5.1.0.
- No other dependencies, no native modules.

## Options

```sh
npx gannet --file <path/to/store.db> --token-file <path/to/token> [--host 127.0.0.1] [--port 8120] [--max-binary-bytes 2147483648] [--types Patient,Observation,...]
```

| Option | Default | Meaning |
| --- | --- | --- |
| `--file` | required | The SQLite file; created if missing, readable by its owner only (0600). Binaries go to `binary/` next to it. |
| `--token-file` | required | Bearer token file. Created on first start (32 random bytes, base64url, 0600 in a 0700 directory); a file whose token is empty or too short is rejected. |
| `--host` | `127.0.0.1` | Interface to listen on. |
| `--port` | `8120` | Port (`0`: any free port). 8120 is an arbitrary default. |
| `--max-binary-bytes` | 2 GiB | Largest Binary body accepted (streamed to disk). JSON bodies are capped at 16 MiB. |
| `--types` | every R4 resource type (147) | Comma-separated resource types the store accepts; others are rejected with 400. A smaller set loads fewer definitions and uses less memory (about 10 MB less RSS for 76 types). |

Gannet reads no environment variables. SIGTERM and SIGINT close the server and the database. A second server on the same port fails before it touches the token file or the database; only one process should run a store (the server or `Store`) on a given file at a time (nothing enforces this); a plain SQLite connection that runs no writes, such as a backup, is fine.
