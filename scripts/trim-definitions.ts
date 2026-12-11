// Writes trimmed copies of @medplum/definitions' base StructureDefinitions (profiles-types.json, profiles-resources.json) for
// loadDefinitions (definitions.ts): parsing the full 35 MB at every start costs about 120 MiB more RSS at startup.
// Kept: every field @medplum/core reads (test/trim-definitions.test.ts compares its type schemas), description and element
// definition included (GraphQL descriptions). Dropped: what no part of the store reads (narrative, differential, mappings, ...).
// Run by `npm run build` (into dist/r4) and before tests (into r4/): `node scripts/trim-definitions.ts [outDir]` (default r4).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Bundle, ElementDefinition, StructureDefinition } from '@medplum/fhirtypes';

const DROP_SD = ['text', 'differential', 'mapping', 'contact', 'publisher', 'purpose', 'copyright', 'jurisdiction', 'keyword', 'meta', 'extension'] as const;
const DROP_ELEMENT = ['comment', 'requirements', 'mapping', 'alias', 'example', 'isModifierReason', 'meaningWhenMissing'] as const;

export function trimDefinitions(srcDir: string, outDir: string): void {
  mkdirSync(outDir, { recursive: true });
  for (const f of ['profiles-types.json', 'profiles-resources.json']) {
    const b = JSON.parse(readFileSync(join(srcDir, f), 'utf8')) as Bundle<StructureDefinition>;
    const entry = (b.entry ?? []).flatMap((e) => {
      const sd = e.resource;
      if (sd?.resourceType !== 'StructureDefinition' || sd.url !== `http://hl7.org/fhir/StructureDefinition/${sd.type}`) return [];
      for (const k of DROP_SD) delete sd[k];
      for (const el of sd.snapshot?.element ?? []) for (const k of DROP_ELEMENT) delete (el as ElementDefinition)[k];
      return [{ resource: sd }];
    });
    writeFileSync(join(outDir, f), JSON.stringify({ resourceType: 'Bundle', type: 'collection', entry }));
  }
}

if (import.meta.main) trimDefinitions(fileURLToPath(new URL('../fhir/r4/', import.meta.resolve('@medplum/definitions'))), process.argv[2] ?? 'r4');
