import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { getDataType, indexStructureDefinitionBundle } from '@medplum/core';
import type { Bundle, StructureDefinition } from '@medplum/fhirtypes';
import { trimDefinitions } from '../scripts/trim-definitions.ts';

const FULL = fileURLToPath(new URL('../fhir/r4/', import.meta.resolve('@medplum/definitions')));
const FILES = ['profiles-types.json', 'profiles-resources.json'];
const out = mkdtempSync(join(tmpdir(), 'gannet-trim-'));
afterAll(() => rmSync(out, { recursive: true, force: true }));

const base = (dir: string): StructureDefinition[] => FILES.flatMap((f) =>
  ((JSON.parse(readFileSync(join(dir, f), 'utf8')) as Bundle<StructureDefinition>).entry ?? []).flatMap((e) => {
    const sd = e.resource;
    return sd?.resourceType === 'StructureDefinition' && sd.url === `http://hl7.org/fhir/StructureDefinition/${sd.type}` ? [sd] : [];
  }));
// What @medplum/core keeps from a set of definitions: its type schema per type (validation, search, GraphQL descriptions).
const schemas = (sds: StructureDefinition[]): Map<string, unknown> => {
  indexStructureDefinitionBundle(sds); // replaces each type's schema
  return new Map(sds.map((sd) => [sd.type, getDataType(sd.type)])); // circular: compared with isDeepStrictEqual
};

describe('trimDefinitions', () => {
  trimDefinitions(FULL, out);
  const full = base(FULL), trimmed = base(out);

  it('trims to base definitions with the same type schemas', () => {
    expect(trimmed.map((sd) => sd.type).sort()).toEqual(full.map((sd) => sd.type).sort());
    const a = schemas(full), b = schemas(trimmed);
    expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
    expect([...a].filter(([t, s]) => !isDeepStrictEqual(b.get(t), s)).map(([t]) => t)).toEqual([]);
  });

  it('drops the unused parts, keeps the descriptions', () => {
    const byType = new Map(full.map((sd) => [sd.type, sd]));
    for (const sd of trimmed) {
      expect(sd.text, sd.type).toBeUndefined();
      expect(sd.differential, sd.type).toBeUndefined();
      expect(sd.mapping, sd.type).toBeUndefined();
      expect(sd.description, sd.type).toBe(byType.get(sd.type)?.description);
    }
    expect(trimmed.find((sd) => sd.type === 'Patient')?.snapshot?.element.find((e) => e.path === 'Patient.birthDate')?.definition).toBeTruthy();
  });

  it('is much smaller', () => {
    expect(statSync(join(out, 'profiles-resources.json')).size).toBeLessThan(10e6);
  });
});
