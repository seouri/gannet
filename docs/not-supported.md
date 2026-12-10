# Not supported

Full FHIR spec support is done: Medplum parity ([GA's stage 1 result](https://github.com/seouri/ga-server/blob/main/docs/superpowers/spikes/2026-11-12-stage1-result.md)) and AEGIS Touchstone FHIR4-0-1-Basic, JSON ([run 3](https://github.com/seouri/ga-server/blob/main/docs/superpowers/spikes/2026-11-13-touchstone-run-3.md)). These stay out by decision; each answers with an error (400, or 404/405 for an unknown route) and an OperationOutcome naming it:

- `_text`, `_content`, `_contained`, special search parameters, `_include=*` (Medplum 5.2.14 refuses it too), `_filter` operators `ew` and `po` (Medplum's parser refuses both: `Invalid operator: ew`), Binary as FHIR JSON and its history, date search values below day precision (`2024`, `2024-05`) and comma lists of dates (400, as Medplum without its `range-search` project feature), and every other operation besides `$validate` and `Patient/$everything` (`$export`, `$graph`, `$match`, `Appointment/$book`, ... : [GA's parity inventory](https://github.com/seouri/ga-server/blob/main/tests/integration/parity/INVENTORY.md) of Medplum's tests lists them).
- FHIR R4 only (the definitions ship R4); one patient-compartment definition (Patient).

Supported but slow on large results: `_sort` by a parameter that is not a date, `_id` or `_lastUpdated` aggregates index rows per candidate instead of walking a sort index.
