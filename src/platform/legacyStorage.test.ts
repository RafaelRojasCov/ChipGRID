import { describe, expect, test } from 'vitest';
import { getMigrated, legacyKey, withLegacyKeys } from './legacyStorage';

function memory(initial: Record<string, unknown> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get: async (k: string) => map.get(k),
    set: async (k: string, v: unknown) => void map.set(k, v),
    del: async (k: string) => void map.delete(k),
    getItem: (k: string) => (map.get(k) as string | undefined) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe('legacy storage keys', () => {
  test('maps both separators back to the old prefix', () => {
    expect(legacyKey('chipgrid.locale')).toBe('pulso8.locale');
    expect(legacyKey('chipgrid:autosave:rescatado')).toBe('pulso8:autosave:rescatado');
  });

  test('localStorage: copies the old value only when the new key is missing', () => {
    const s = memory({ 'pulso8.locale': 'en' });
    expect(getMigrated(s, 'chipgrid.locale')).toBe('en');
    expect(s.map.get('chipgrid.locale')).toBe('en');
    s.map.set('chipgrid.locale', 'es');
    expect(getMigrated(s, 'chipgrid.locale')).toBe('es');
    expect(getMigrated(memory(), 'chipgrid.locale')).toBeNull();
  });

  test('key-value store: migrates on read and delete clears both keys', async () => {
    const s = memory({ 'pulso8:autosave': { text: 'x', dirty: true } });
    const kv = withLegacyKeys(s);
    expect(await kv.get('chipgrid:autosave')).toEqual({ text: 'x', dirty: true });
    expect(s.map.get('chipgrid:autosave')).toEqual({ text: 'x', dirty: true });
    await kv.del('chipgrid:autosave');
    expect(await kv.get('chipgrid:autosave')).toBeUndefined();
    expect(s.map.has('pulso8:autosave')).toBe(false);
  });
});
