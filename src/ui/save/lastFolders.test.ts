import { expect, test } from 'vitest';
import type { KeyValue } from '../../song/autosave';
import { createLastFolders, FOLDERS_KEY, memoryOf } from './lastFolders';

/** IndexedDB falso: un Map, con los mismos métodos que usa la aplicación. */
function fakeKv(initial: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    get: async (key: string) => data.get(key),
    set: async (key: string, value: unknown) => void data.set(key, value),
    del: async (key: string) => void data.delete(key),
  } satisfies KeyValue & { data: Map<string, unknown> };
}

test('la clave es pulso8:carpetas', () => {
  expect(FOLDERS_KEY).toBe('pulso8:carpetas');
});

test('guarda y lee por memoria', async () => {
  const kv = fakeKv();
  const folders = createLastFolders(kv);
  expect(await folders.get('song')).toBeNull();
  await folders.set('song', '/Users/r/Documents');
  await folders.set('audio', '/Users/r/Music/Pulso8');
  expect(await folders.get('song')).toBe('/Users/r/Documents');
  expect(await folders.get('audio')).toBe('/Users/r/Music/Pulso8');
  expect(await folders.get('pack')).toBeNull();
  expect(kv.data.get(FOLDERS_KEY)).toEqual({ song: '/Users/r/Documents', audio: '/Users/r/Music/Pulso8' });
});

test('dos escrituras seguidas no se pisan', async () => {
  const folders = createLastFolders(fakeKv());
  await Promise.all([folders.set('song', '/a'), folders.set('pack', '/b')]);
  expect(await folders.get('song')).toBe('/a');
  expect(await folders.get('pack')).toBe('/b');
});

test('WAV y MP3 comparten la memoria del audio', () => {
  expect(memoryOf('mp3')).toBe('audio');
  expect(memoryOf('wav')).toBe('audio');
  expect(memoryOf('song')).toBe('song');
  expect(memoryOf('pack')).toBe('pack');
});

test.each([['texto'], [42], [null], [['/a']], [{ song: 7 }], [{ song: '' }]])('un valor dañado (%j) devuelve null', async (value) => {
  const folders = createLastFolders(fakeKv({ [FOLDERS_KEY]: value }));
  expect(await folders.get('song')).toBeNull();
});

test('un valor dañado se sustituye al guardar', async () => {
  const kv = fakeKv({ [FOLDERS_KEY]: 'texto' });
  await createLastFolders(kv).set('audio', '/m');
  expect(kv.data.get(FOLDERS_KEY)).toEqual({ audio: '/m' });
});

test('si el almacén falla, se sigue sin recordar', async () => {
  const broken: KeyValue = {
    get: () => Promise.reject(new Error('sin IndexedDB')),
    set: () => Promise.reject(new Error('sin IndexedDB')),
    del: () => Promise.reject(new Error('sin IndexedDB')),
  };
  const folders = createLastFolders(broken);
  expect(await folders.get('song')).toBeNull();
  await expect(folders.set('song', '/a')).resolves.toBeUndefined();
});
