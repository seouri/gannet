import { describe, expect, it, vi } from 'vitest';

// Which files loadDefinitions reads (its own file: the definitions index is global, one load per process).
const read: string[] = [];
vi.mock('node:fs', async (orig) => {
  const fs = await orig<typeof import('node:fs')>();
  const readFileSync = ((p: Parameters<typeof fs.readFileSync>[0], ...rest: unknown[]) => {
    read.push(String(p instanceof URL ? p.pathname : p));
    return (fs.readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
  }) as typeof fs.readFileSync;
  return { ...fs, readFileSync, default: { ...fs, readFileSync } };
});

describe('loadDefinitions files', () => {
  it('reads the trimmed StructureDefinitions, never the full files', async () => {
    const { loadDefinitions } = await import('../definitions.ts');
    loadDefinitions(['Patient']);
    for (const f of ['profiles-types.json', 'profiles-resources.json']) {
      expect(read.some((p) => p.endsWith(`/r4/${f}`) && !p.includes('@medplum/definitions')), f).toBe(true);
      expect(read.filter((p) => p.includes('@medplum/definitions') && p.endsWith(f))).toEqual([]);
    }
  });
});
