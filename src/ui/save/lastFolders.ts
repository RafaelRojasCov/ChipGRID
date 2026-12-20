import { idbKeyValue, type KeyValue } from '../../song/autosave';
import type { FolderMemory, SaveFormat } from './saveTypes';

export const FOLDERS_KEY = 'chipgrid:carpetas';
/** El último formato de audio guardado: el que Exportar propone. */
export const AUDIO_KEY = 'chipgrid:ultimo-audio';
/** Cuánto se espera al almacén: si no responde, la ventana abre en la carpeta de siempre. */
const READ_TIMEOUT = 1000;

type Stored = Partial<Record<FolderMemory, string>>;

/** WAV y MP3 recuerdan la misma carpeta; canción y paquete, cada uno la suya. */
export function memoryOf(format: SaveFormat): FolderMemory {
  return format === 'wav' || format === 'mp3' || format === 'ogg' ? 'audio' : format;
}

function isStored(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * La última carpeta en que se guardó cada tipo, y el último audio, en IndexedDB. Si el almacén
 * falla, no se recuerda.
 */
export function createLastFolders(kv: KeyValue = idbKeyValue, readTimeout = READ_TIMEOUT) {
  /** Las escrituras van una tras otra: dos seguidas no se pisan. */
  let queue: Promise<void> = Promise.resolve();

  /** Lo guardado con esa clave; undefined si no hay, si falla o si el almacén no responde. */
  const readKey = async (key: string): Promise<unknown> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), readTimeout);
    });
    try {
      return await Promise.race([kv.get(key), timedOut]);
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };

  const read = async (): Promise<Stored> => {
    const value = await readKey(FOLDERS_KEY);
    return isStored(value) ? (value as Stored) : {};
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

    /** El formato de audio que se guardó la última vez; WAV la primera. */
    async lastAudio(): Promise<'wav' | 'mp3' | 'ogg'> {
      const stored = await readKey(AUDIO_KEY);
      return stored === 'mp3' || stored === 'ogg' ? stored : 'wav';
    },

    async setLastAudio(format: 'wav' | 'mp3' | 'ogg'): Promise<void> {
      try {
        await kv.set(AUDIO_KEY, format);
      } catch {
        // Como las carpetas: si no se puede recordar, Exportar propone WAV.
      }
    },
  };
}

export const lastFolders = createLastFolders();
