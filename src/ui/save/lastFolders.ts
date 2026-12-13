import { idbKeyValue, type KeyValue } from '../../song/autosave';
import type { FolderMemory, SaveFormat } from './saveTypes';

export const FOLDERS_KEY = 'pulso8:carpetas';
/** Cuánto se espera al almacén: si no responde, la ventana abre en la carpeta de siempre. */
const READ_TIMEOUT = 1000;

type Stored = Partial<Record<FolderMemory, string>>;

/** WAV y MP3 recuerdan la misma carpeta; canción y paquete, cada uno la suya. */
export function memoryOf(format: SaveFormat): FolderMemory {
  return format === 'wav' || format === 'mp3' ? 'audio' : format;
}

function isStored(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** La última carpeta en que se guardó cada tipo, en IndexedDB. Si el almacén falla, no se recuerda. */
export function createLastFolders(kv: KeyValue = idbKeyValue, readTimeout = READ_TIMEOUT) {
  /** Las escrituras van una tras otra: dos seguidas no se pisan. */
  let queue: Promise<void> = Promise.resolve();

  const read = async (): Promise<Stored> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), readTimeout);
    });
    try {
      const value: unknown = await Promise.race([kv.get(FOLDERS_KEY), timedOut]);
      return isStored(value) ? (value as Stored) : {};
    } catch {
      return {};
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    async get(memory: FolderMemory): Promise<string | null> {
      const path = (await read())[memory];
      return typeof path === 'string' && path !== '' ? path : null;
    },

    set(memory: FolderMemory, path: string): Promise<void> {
      queue = queue.then(async () => {
        try {
          const stored = await read();
          const next: Stored = {};
          for (const key of ['song', 'audio', 'pack'] as const) {
            const value = stored[key];
            if (typeof value === 'string' && value !== '') next[key] = value;
          }
          next[memory] = path;
          await kv.set(FOLDERS_KEY, next);
        } catch {
          // Recordar la carpeta es una ayuda: si no se puede, se sigue sin ella.
        }
      });
      return queue;
    },
  };
}

export const lastFolders = createLastFolders();
