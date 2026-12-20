import {
  BINARY_OPEN_TYPES,
  type BinaryKind,
  type FilePort,
  type Host,
  type HostHooks,
  type OpenedFile,
  TEXT_TYPES,
  type TextKind,
} from './files';

/** Lo que se usa de File System Access (no está en los tipos de TypeScript). */
interface Writable {
  write(data: string | Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}
interface FileHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<Writable>;
}
interface PickerOptions {
  suggestedName?: string;
  multiple?: boolean;
  types?: Array<{ description: string; accept: Record<string, string[]> }>;
}
type FsWindow = Window & {
  showOpenFilePicker?: (options?: PickerOptions) => Promise<FileHandle[]>;
};

/** Lo que ofrece el selector para abrir cada tipo de archivo de texto. */
const pickerTypes = (kind: TextKind) => [
  { description: TEXT_TYPES[kind].description, accept: { 'application/json': TEXT_TYPES[kind].extensions.map((e) => `.${e}`) } },
];

/** El handle de lo que solo se pudo descargar: no hay dónde volver a escribir, se descarga otra vez. */
const DOWNLOAD = Object.freeze({ download: true });

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

const isFileHandle = (handle: unknown): handle is FileHandle =>
  typeof handle === 'object' && handle !== null && typeof (handle as FileHandle).createWritable === 'function';

async function writeTo(handle: FileHandle, data: string | Uint8Array<ArrayBuffer>): Promise<void> {
  // La escritura no toca el archivo hasta `close`: si falla, queda lo anterior.
  const writable = await handle.createWritable();
  try {
    await writable.write(data);
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
  await writable.close();
}

function download(win: Window, data: BlobPart, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = win.document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Se deja un momento: algunos navegadores empiezan la descarga después del clic.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Sin File System Access: un campo de archivo, con detección de «Cancelar». */
function pickWithInput(win: Window, extensions: string[]): Promise<File | null> {
  return new Promise((resolve) => {
    const input = win.document.createElement('input');
    input.type = 'file';
    input.accept = extensions.map((extension) => `.${extension}`).join(',');
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

/**
 * En el navegador, la ventana de guardado siempre descarga: una página no puede elegir carpeta.
 * Una canción abierta con `showOpenFilePicker` sí conserva su archivo, y Guardar escribe en él.
 */
export function createWebHost(win: FsWindow = window): Host {
  const files: FilePort = {
    async open(kind: TextKind = 'song'): Promise<OpenedFile | null> {
      if (win.showOpenFilePicker) {
        let handle: FileHandle | undefined;
        try {
          [handle] = await win.showOpenFilePicker({ multiple: false, types: pickerTypes(kind) });
        } catch (error) {
          if (isAbort(error)) return null;
          throw error;
        }
        if (!handle) return null;
        const file = await handle.getFile();
        return { name: file.name, text: await file.text(), handle };
      }
      const file = await pickWithInput(win, TEXT_TYPES[kind].extensions);
      return file ? { name: file.name, text: await file.text(), handle: DOWNLOAD } : null;
    },

    // Siempre con un campo de archivo: vale en todos los navegadores y no hace falta volver a escribir.
    async openBinary(kind: BinaryKind) {
      const file = await pickWithInput(win, BINARY_OPEN_TYPES[kind].extensions);
      return file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null;
    },

    async save(text, name, handle) {
      if (isFileHandle(handle)) await writeTo(handle, text);
      else download(win, text, name, 'application/json');
    },

    async writeTarget(target, bytes, mime) {
      download(win, bytes as Uint8Array<ArrayBuffer>, target.fileName, mime);
      return DOWNLOAD;
    },
  };

  return {
    files,
    folders: null,
    attach({ isDirty }: HostHooks) {
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (!isDirty()) return;
        event.preventDefault();
        // Algunos navegadores todavía piden esto.
        event.returnValue = '';
      };
      win.addEventListener('beforeunload', onBeforeUnload);
      return () => win.removeEventListener('beforeunload', onBeforeUnload);
    },
  };
}
