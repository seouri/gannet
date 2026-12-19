import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs, { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../store.ts';

describe('Store binaries', () => {
  let dir: string, store: Store;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'store-bin-')); store = new Store(join(dir, 'store.db'), { terminology: [] }); });
  afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const put = (contentType: string, data: Uint8Array) => store.putBinaryStream(contentType, [data]);

  it('put then get returns the same bytes and content type; file 0600 in a 0700 dir', async () => {
    const data = randomBytes(1000);
    const { id } = await put('application/pdf', data);
    const got = store.openBinary(id)!;
    expect(got.contentType).toBe('application/pdf');
    expect(Buffer.from(await new Response(got.stream()).arrayBuffer()).equals(data)).toBe(true);
    expect(statSync(join(dir, 'binary', id)).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, 'binary')).mode & 0o777).toBe(0o700);
  });

  it('unknown id is undefined', () => {
    expect(store.openBinary('nope')).toBeUndefined();
  });

  it('a 20 MB payload streams in and out with the same hash', async () => {
    const hash = createHash('sha256');
    async function* chunks() { for (let i = 0; i < 20; i++) { const c = randomBytes(1 << 20); hash.update(c); yield c; } }
    const { id } = await store.putBinaryStream('application/octet-stream', chunks());
    const b = store.openBinary(id)!;
    expect(b.size).toBe(20 << 20);
    const back = createHash('sha256');
    for await (const c of b.stream()) back.update(c);
    expect(back.digest('hex')).toBe(hash.digest('hex'));
    expect(readdirSync(join(dir, 'binary'))).toEqual([id]); // no temp file left
  });

  it('a failed stream leaves no file and no row', async () => {
    async function* bad() { yield new Uint8Array(10); throw new Error('boom'); }
    await expect(store.putBinaryStream('x/y', bad())).rejects.toThrow('boom');
    expect(readdirSync(join(dir, 'binary'))).toEqual([]);
    expect(store.db.prepare('select count(*) n from binaries').get()).toEqual({ n: 0 });
  });

  it('an insert failure leaves no file and no row', async () => {
    await put('a/b', new Uint8Array(1)); // creates the dir
    const before = readdirSync(join(dir, 'binary')).sort();
    store.db.exec('alter table binaries rename to binaries_x');
    await expect(store.putBinaryStream('a/b', (async function* () { yield new Uint8Array(5); })())).rejects.toThrow();
    expect(readdirSync(join(dir, 'binary')).sort()).toEqual(before);
    expect(store.db.prepare('select count(*) n from binaries_x').get()).toEqual({ n: 1 });
  });

  // Requests interleave at the await while the bytes stream in; the checks before it are made again after it.
  const slow = (data: Uint8Array) => { let go!: () => void; const gate = new Promise<void>((r) => (go = r)); return { go, body: (async function* () { await gate; yield data; })() }; };
  const text = async (s: ReadableStream<Uint8Array>) => Buffer.from(await new Response(s).arrayBuffer()).toString();

  it('a replace whose Binary is deleted while its bytes stream in is 404 and does not bring it back', async () => {
    const { id } = await put('text/plain', Buffer.from('old'));
    const s = slow(Buffer.from('new'));
    const replace = store.putBinaryStream('text/plain', s.body, id, true);
    store.deleteBinary(id);
    s.go();
    await expect(replace).rejects.toMatchObject({ status: 404 });
    expect(store.openBinary(id)).toBeUndefined();
    expect(readdirSync(join(dir, 'binary'))).toEqual([]);
  });

  it('two writes of the same new id: the second is 409 and the first keeps its bytes', async () => {
    const id = randomUUID();
    const a = slow(Buffer.from('first')), b = slow(Buffer.from('second'));
    const pa = store.putBinaryStream('text/a', a.body, id), pb = store.putBinaryStream('text/b', b.body, id);
    a.go(); await pa; b.go();
    await expect(pb).rejects.toMatchObject({ status: 409 });
    expect(store.openBinary(id)!.contentType).toBe('text/a');
    expect(await text(store.openBinary(id)!.stream())).toBe('first');
  });

  it('a replace that fails after its rename leaves the row describing the new bytes', async () => {
    const { id } = await put('text/plain', Buffer.from('old'));
    const fsync = fs.fsyncSync;
    let n = 0;
    fs.fsyncSync = (fd) => { if (++n === 2) throw new Error('EIO'); fsync(fd); }; // the 2nd fsync is the directory's, after the rename
    syncBuiltinESMExports();
    try { await expect(store.putBinaryStream('image/png', [Buffer.from('new bytes')], id, true)).rejects.toThrow('EIO'); }
    finally { fs.fsyncSync = fsync; syncBuiltinESMExports(); }
    const b = store.openBinary(id)!;
    expect([b.contentType, b.size, await text(b.stream())]).toEqual(['image/png', 9, 'new bytes']);
  });

  it('size is the file\'s, even when the row is stale (a replace whose row update failed)', async () => {
    const { id } = await put('text/plain', Buffer.from('old'));
    store.db.prepare('update binaries set size = 999 where id = ?').run(id);
    expect(store.openBinary(id)!.size).toBe(3);
  });

  it('stream() reads the bytes the row described even if the file is replaced or deleted before it is read', async () => {
    const { id } = await put('text/plain', Buffer.from('old'));
    const before = store.openBinary(id)!.stream();
    await store.putBinaryStream('text/plain', [Buffer.from('new, longer')], id, true);
    const after = store.openBinary(id)!.stream();
    store.deleteBinary(id);
    expect([await text(before), await text(after)]).toEqual(['old', 'new, longer']);
  });

  it('path-like ids are unknown; stale temp files are swept at construction', async () => {
    await put('a/b', new Uint8Array(1));
    writeFileSync(join(dir, 'binary', '.abc.tmp'), 'x');
    expect(store.openBinary('../x')).toBeUndefined();
    expect(store.openBinary('.abc.tmp')).toBeUndefined();
    store.close();
    store = new Store(join(dir, 'store.db'), { terminology: [] });
    expect(readdirSync(join(dir, 'binary')).some((f) => f.endsWith('.tmp'))).toBe(false);
  });
});
