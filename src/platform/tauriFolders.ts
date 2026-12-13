import { invoke } from '@tauri-apps/api/core';
import type { FolderListing, FolderPort, Place } from './folders';
import { toFolderError } from './tauriErrors';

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
