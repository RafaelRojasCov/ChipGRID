/**
 * Storage keys used to start with `pulso8` (the app's previous name). Reading a `chipgrid` key that
 * is missing copies the value of its old key, so nobody loses their autosave, packs or settings.
 * Old keys are left in place: they are harmless and keep a downgrade working.
 */
export const legacyKey = (key: string): string => key.replace(/^chipgrid(?=[.:])/, 'pulso8');

interface SyncStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** `getItem` for `localStorage`-like storage: falls back to the old key and copies it over. */
export function getMigrated(storage: SyncStorage | undefined, key: string): string | null {
  if (!storage) return null;
  const current = storage.getItem(key);
  if (current !== null) return current;
  const old = storage.getItem(legacyKey(key));
  if (old === null) return null;
  try {
    storage.setItem(key, old);
  } catch {
    // The value is still returned: copying is best effort.
  }
  return old;
}

interface AsyncStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
}

/** Wraps a key-value store so reads fall back to (and copy from) the old key; deletes clear both. */
export function withLegacyKeys(base: AsyncStore): AsyncStore {
  return {
    async get(key) {
      const current = await base.get(key);
      if (current !== undefined) return current;
      const old = await base.get(legacyKey(key));
      if (old === undefined) return undefined;
      try {
        await base.set(key, old);
      } catch {
        // The value is still returned: copying is best effort.
      }
      return old;
    },
    set: (key, value) => base.set(key, value),
    async del(key) {
      await base.del(key);
      // Otherwise the old copy would come back on the next read.
      if (legacyKey(key) !== key) await base.del(legacyKey(key));
    },
  };
}
