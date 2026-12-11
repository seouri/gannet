import { describe, expect, it, vi } from 'vitest';

// A checkout installed without its build scripts has no r4/: the error says how to make it.
vi.mock('node:fs', async (orig) => {
  const fs = await orig<typeof import('node:fs')>();
  const readFileSync = ((p: Parameters<typeof fs.readFileSync>[0], ...rest: unknown[]) => {
    if (String(p instanceof URL ? p.pathname : p).includes('/r4/profiles-')) throw Object.assign(new Error(`ENOENT: no such file, open '${String(p)}'`), { code: 'ENOENT' });
    return (fs.readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
  }) as typeof fs.readFileSync;
  return { ...fs, readFileSync, default: { ...fs, readFileSync } };
});

describe('loadDefinitions without the trimmed files', () => {
  it('names the command that writes them', async () => {
    const { loadDefinitions } = await import('../definitions.ts');
    expect(() => loadDefinitions(['Patient'])).toThrow(/npm run trim.*npm run build/);
  });
});
