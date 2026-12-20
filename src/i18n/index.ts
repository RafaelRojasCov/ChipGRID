import { useSyncExternalStore } from 'react';
import { en } from './en';
import { es } from './es';
import { getMigrated } from '../platform/legacyStorage';

export type Locale = 'es' | 'en';
export const LOCALES: readonly Locale[] = ['es', 'en'];
/** Each language is named in itself, so it is readable whatever the current one is. */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { es: 'Español', en: 'English' };

type Widen<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends (...args: infer A) => infer R
      ? (...args: A) => Widen<R>
      : T extends readonly (infer U)[]
        ? readonly Widen<U>[]
        : T extends object
          ? { readonly [K in keyof T]: Widen<T[K]> }
          : T;

/** The shape every dictionary must have: the Spanish one is the reference. */
export type Strings = Widen<typeof es>;

const DICTIONARIES: Readonly<Record<Locale, Strings>> = { es, en };
const STORAGE_KEY = 'chipgrid.locale';

const isLocale = (value: unknown): value is Locale => value === 'es' || value === 'en';

function detect(): Locale {
  try {
    const stored = getMigrated(globalThis.localStorage, STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // Storage may be blocked: fall through to the browser language.
  }
  const language = globalThis.navigator?.language ?? 'es';
  return language.toLowerCase().startsWith('es') ? 'es' : 'en';
}

let current: Locale = detect();
const listeners = new Set<() => void>();

export const getLocale = (): Locale => current;

/** Changes the language of the whole app. `persist: false` keeps it for this session only (tests). */
export function setLocale(next: Locale, { persist = true }: { persist?: boolean } = {}): void {
  if (next === current) return;
  current = next;
  if (persist) {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, next);
    } catch {
      // Not being able to remember the choice is not worth a failure.
    }
  }
  for (const listener of listeners) listener();
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Re-renders the component when the language changes. */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getLocale);
}

const lookup = (path: readonly string[]): unknown => {
  let value: unknown = DICTIONARIES[current];
  for (const key of path) value = (value as Record<string, unknown> | undefined)?.[key];
  return value;
};

function view(path: readonly string[]): unknown {
  return new Proxy(
    {},
    {
      get(_, key) {
        if (typeof key === 'symbol') return undefined;
        const value = lookup([...path, key]);
        return value !== null && typeof value === 'object' && !Array.isArray(value) ? view([...path, key]) : value;
      },
      has: (_, key) => typeof key === 'string' && key in (lookup(path) as object),
      ownKeys: () => Reflect.ownKeys(lookup(path) as object),
      getOwnPropertyDescriptor: (_, key) =>
        typeof key === 'string' && key in (lookup(path) as object)
          ? { enumerable: true, configurable: true }
          : undefined,
    },
  );
}

/**
 * The texts of the current language. Reads are lazy: `const t = strings.topBar` stays valid after a
 * language change, but anything computed from it once at module load (a constant array of labels)
 * keeps the old language. Compute those inside the component instead.
 */
export const strings = view([]) as Strings;
