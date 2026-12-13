import { invoke } from '@tauri-apps/api/core';
import { FolderError, type FolderErrorKind, type FolderListing, type FolderPort, type Place } from './folders';
import { describeError } from './tauri';

const KINDS: readonly FolderErrorKind[] = ['notAllowed', 'storageFull', 'permissionDenied', 'notFound', 'readOnly', 'exists', 'other'];

/** Un rechazo de Tauri (`SaveError`) hecho `FolderError`: el kind conocido y el texto en español. */
function toFolderError(error: unknown): FolderError {
  const raw = typeof error === 'object' && error !== null && 'kind' in error ? (error as { kind: unknown }).kind : undefined;
  const kind = KINDS.find((known) => known === raw) ?? 'other';
  return new FolderError(kind, describeError(error));
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await (args ? invoke<T>(command, args) : invoke<T>(command));
  } catch (error) {
    throw toFolderError(error);
  }
}

/** Las carpetas del escritorio, con los comandos de la aplicación. */
export function createTauriFolders(): FolderPort {
  return {
    places: () => call<Place[]>('places'),
    list: (path) => call<FolderListing>('list_dir', { path }),
    makeDir: (parent, name) => call<string>('make_dir', { parent, name }),
    exists: (path) => call<boolean>('file_exists', { path }),
    join(dir, name) {
      const separator = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
      return dir.endsWith(separator) ? dir + name : dir + separator + name;
    },
  };
}
