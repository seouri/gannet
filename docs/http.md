# HTTP surface

Every request except `GET /healthz` needs `Authorization: Bearer <token>` (compared in constant time); requests without it get 401. `GET /healthz` returns 200 once the token and the database are open, otherwise 503, and has an empty body.

Under `/fhir/R4/`:

- JSON only (FHIR R4 requires a server to support at least one of JSON or XML): `_format` naming XML, or an `Accept` whose types are all XML, gets 406; an XML body gets 415, each with an OperationOutcome `not-supported`. Binary routes keep any content type.
- `GET|POST <Type>` (search; `POST <Type>/_search` with a form body); system-level search `GET ?_type=A,B` (or `POST _search`; as in Medplum, `<Type>?_type=A,B` is the same search and the last `_type` wins): filters and `_sort` (`_id`, `_lastUpdated`, as in Medplum) common to the types, paged by cursor across them; `GET <Type>/<id>`, `PUT <Type>/<id>` (`If-Match` → 412 on another version), `PATCH <Type>/<id>` (JSON Patch, or FHIRPath Patch as a Parameters), `DELETE <Type>/<id>` (`If-Match`); `POST <Type>` (`If-None-Exist`).
- Conditional `PUT <Type>?query`, `PATCH <Type>?query` (JSON Patch) and `DELETE <Type>?query`.
- History: `<Type>/<id>/_history[/<vid>]`, `<Type>/_history`, `_history` (`_count`, `_since`).
- `POST /` batch and transaction bundles (urn rewriting, including urns whose colons are URL-encoded inside strings; conditional references; GET/POST/PUT/PATCH/DELETE entries, a PATCH entry's patch as a base64 JSON Patch `Binary` or a `Parameters` (FHIRPath Patch, or JSON Patch as `op` parts); `POST Binary` entries with base64 `data` (top-level entries; a transaction that fails, or a batch rejected with a 4xx, stores none of them; a bundle whose entries committed and whose response then fails keeps them), a nested bundle as a `POST /` entry).
- `Patient/<id>/$everything` (`_count`, `_offset`, `_since`, `_type`, `start` and `end` by Medplum's care dates); `<Type>/$validate`.
- `POST $graphql` (`graphql.ts`, `graphql-types.ts`, ported from Medplum 5.2.14's `fhir-router` GraphQL):
  - Request: `{ query, operationName?, variables? }`. The schema is built on the first request. `$graphql` can also be sent as a batch entry. `GET $graphql` returns 400 `Unknown resource type`, as in Medplum.
  - Reads and searches: read by id (`Patient(id:)`) and search (`PatientList(...)`, every search parameter with `-` as `_`, `_count` at most 1000, `_sort`, `_filter`, `_cursor`) over the store's own types; each read and search runs as a request through the REST path. A 200 is the GraphQL result as `application/json` (a missing read is `null` with its error, as in Medplum).
  - References and lists: a Reference's `resource` (read once per query; `null` with a `Not found` error for a contained, absolute or missing reference, or a type the store does not hold, as Medplum's server does), reverse lookups (`ObservationList(_reference: subject)`, `ObservationConnection(...)`), list-field arguments (`_count`, `_offset`, `fhirpath`, an element's string property such as `use` or `url`) and the Connection API (`PatientConnection`: `count`, `offset`, `pageSize`, `edges`, `next` as a `_cursor`).
  - Mutations: `mutation { PatientCreate(res:) … }`, `PatientUpdate(id:, res:)`, `PatientPatch(id:, patch: [{ op, path, value }])`, `PatientDelete(id:)`. Each runs as a REST write and is validated the same way (its OperationOutcome text is the field's error; `Invalid resourceType` or `Invalid ID` when `res` names another type or id, as in Medplum; `res` has no `contained`, as in Medplum), and a later read of that record in the same request sees the write.
  - Errors: a `contained` resource of a type the store does not hold is a field error (`Abstract type "ResourceList" was resolved to a type "<Type>" that does not exist inside the schema.`: the list is `null`, and the rest of the result stands). A missing query, a syntax error or a validation error (a type the store does not hold) returns 400, and a schema query (`__schema`, `__type`) with introspection off returns 403, each with an OperationOutcome.
- `Binary`: `POST` and `PUT Binary/<id>` stream the raw body to disk (`Content-Encoding` gzip or deflate decoded), `GET Binary/<id>` streams it back, `DELETE`.
- `GET metadata`: a CapabilityStatement describing what this store supports.
- Writes drop empty values (`identifier: []`, `display: ''`), as Medplum does; an empty array item (`''` or `{}`) is rejected with 400, as in Medplum (R4 JSON has no empty values).
- `ETag`, `Last-Modified` and `Location` headers as Medplum sends them; errors are OperationOutcomes. `_pretty=true` indents; `Prefer: return=minimal` sends an empty body.

Search supports the common FHIR search features:

- Every parameter type except special, and all prefixes.
- The modifiers `:missing`, `:exact`, `:contains`, `:text`, `:not`, `:identifier` (`subject:identifier=sys|value`), `:of-type` (an Identifier's `typeSystem|typeCode|value`), a token's `:in` and `:not-in` (a ValueSet's url, or `ValueSet/<id>`) and `:above` and `:below` (`system|code`, by the CodeSystem's is-a hierarchy), a uri's `:above` and `:below` (by path segment), and reference type modifiers (`subject:Patient`).
- Composite parameters (`code-value-quantity=http://loinc.org|2093-3$gt200`: one repetition's components, each by its own type).
- Chains and reverse chains (`_has`), mixed and nested up to Medplum's limit of three links, through canonical references and `_compartment` too (a link with several target types names one, `subject:Patient.name`, as in Medplum).
- `_include`/`_revinclude` with `:iterate` (Medplum's limit: 5 rounds, 1000 entries, then 400, checked after each include query; a repeated include runs once) and through canonical references (resolved by `url`).
- `_sort`, `_count`, `_elements`, `_summary` (`true`, `data`, `text`, `count`, `false`; on searches only: a read ignores it, as in Medplum), `_total`, and `_filter`, with `ss`, `sb`, `in` and `ni` on tokens.
- Paging by cursor (`_offset` at most 10000, Medplum's default; a larger one is rejected with 400).

A string search ignores case and accents, as R4 specifies (`name=jose` finds José; `:exact` compares as written). Anything unsupported is rejected with a 400 OperationOutcome naming it, never answered with a silently wrong result.
