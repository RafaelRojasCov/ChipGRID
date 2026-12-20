import { strings } from '../i18n';
import type { SaveTarget } from '../ui/save/saveTypes';
import type { FolderPort } from './folders';

export const FILE_EXTENSION = 'chipgrid';
export const PACK_EXTENSION = 'chipgridpack';
/** Extensions from when the app was called Pulso8: still opened, never written. */
export const LEGACY_FILE_EXTENSION = 'pulso8';
export const LEGACY_PACK_EXTENSION = 'pulso8pack';
export const WAV_EXTENSION = 'wav';
export const MP3_EXTENSION = 'mp3';
export const OGG_EXTENSION = 'ogg';

/** Los archivos de texto que se abren: canciones y paquetes de sonidos. */
export type TextKind = 'song' | 'pack';
export const TEXT_TYPES: Record<TextKind, { extension: string; extensions: string[]; description: string }> = {
  song: { extension: FILE_EXTENSION, extensions: [FILE_EXTENSION, LEGACY_FILE_EXTENSION], description: strings.file.pickerDescription },
  pack: { extension: PACK_EXTENSION, extensions: [PACK_EXTENSION, LEGACY_PACK_EXTENSION], description: strings.packs.pickerDescription },
};

/** ¿Tiene el nombre esa extensión? Sin distinguir mayúsculas. */
export function hasExtension(name: string, extension: string): boolean {
  return name.toLowerCase().endsWith(`.${extension}`);
}

/** ¿Es un paquete de sonidos, con la extensión de ahora o la antigua? */
export const isPackFile = (name: string): boolean =>
  hasExtension(name, PACK_EXTENSION) || hasExtension(name, LEGACY_PACK_EXTENSION);

/** Cómo se presenta cada tipo de archivo de audio en las descargas. */
export const BINARY_TYPES: Record<string, { mime: string }> = {
  [WAV_EXTENSION]: { mime: 'audio/wav' },
  [MP3_EXTENSION]: { mime: 'audio/mpeg' },
  [OGG_EXTENSION]: { mime: 'audio/ogg' },
};

/** Los archivos binarios que se abren: audio para hacer un sample. */
export type BinaryKind = 'audio';

/**
 * Formatos de audio que se pueden importar como sample. El `.dmc` ya es DPCM del chip: se usa tal
 * cual, sin decodificar; quien lo abre lo distingue por la extensión.
 */
export const AUDIO_EXTENSIONS = ['wav', 'mp3', 'ogg', 'flac', 'm4a', 'aac', 'dmc'];

export const BINARY_OPEN_TYPES: Record<BinaryKind, { extensions: string[]; description: string }> = {
  audio: { extensions: AUDIO_EXTENSIONS, description: strings.sampleImport.pickerDescription },
};

export interface OpenedBinary {
  name: string;
  bytes: Uint8Array;
}

export interface OpenedFile {
  name: string;
  text: string;
  /** Lo que `save` necesita para volver a escribir en el mismo sitio. */
  handle: unknown;
}

export interface FilePort {
  /** Pide un archivo de ese tipo (por omisión, una canción); null si se canceló. */
  open(kind?: TextKind): Promise<OpenedFile | null>;
  /**
   * Vuelve a escribir en el archivo de `handle` (el de uno abierto o ya guardado), sin preguntar.
   * En el navegador, si no hay dónde volver a escribir, descarga otra vez con `name`.
   */
  save(text: string, name: string, handle: unknown): Promise<void>;
  /** Pide un archivo binario de ese tipo y lo lee entero; null si se canceló. */
  openBinary(kind: BinaryKind): Promise<OpenedBinary | null>;
  /**
   * Escribe en el sitio elegido en la ventana de guardado. Devuelve el handle con que `save` vuelve
   * a escribir ahí: en el escritorio la ruta; en el navegador, que descarga, una señal de descarga.
   * En el escritorio rechaza con un `FolderError`.
   */
  writeTarget(target: SaveTarget, bytes: Uint8Array, mime: string): Promise<unknown>;
}

/** Lo que la interfaz le pide a cada plataforma además de los archivos. */
export interface HostHooks {
  isDirty(): boolean;
  /** El usuario quiere cerrar la ventana: true si se puede cerrar. */
  requestClose(): Promise<boolean>;
  /** Último paso antes de cerrar la ventana: vuelca el autoguardado y espera a los guardados en curso. */
  beforeClose(): Promise<void>;
  /** Se pidió abrir un archivo desde fuera (doble clic en el sistema). */
  openRequested(file: OpenedFile): void;
  /** No se pudo leer el archivo que se pidió abrir desde fuera. */
  openFailed(reason: string): void;
  /**
   * Se soltaron paquetes de sonidos sobre la ventana, ya leídos. Solo en el escritorio: en el
   * navegador, soltar un archivo llega a la página como un evento normal.
   */
  packsDropped?(files: OpenedFile[]): void;
  /** Se está arrastrando (o se dejó de arrastrar) un paquete de sonidos sobre la ventana. */
  packDragging?(active: boolean): void;
}

export interface Host {
  files: FilePort;
  /** Las carpetas para la ventana de guardado; null en el navegador, que descarga. */
  folders: FolderPort | null;
  /** Engancha el cierre y la apertura desde fuera; devuelve cómo soltarlos. */
  attach(hooks: HostHooks): () => void;
}

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;
const MAX_NAME = 100;

/** Un texto hecho nombre de archivo válido en Windows, macOS y Linux, con la extensión dada. */
export function safeFileName(text: string, extension: string): string {
  let base = text
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]+/g, '-')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
    .trim()
    .slice(0, MAX_NAME)
    .replace(/[. ]+$/, '');
  if (base === '') base = strings.file.untitled;
  // Windows reserva estos nombres con cualquier extensión.
  if (RESERVED.test(base)) base += '_';
  return `${base}.${extension}`;
}

/** El título de la canción hecho nombre de archivo, con su extensión. */
export function songFileName(title: string): string {
  return safeFileName(title, FILE_EXTENSION);
}

/** «título - patrón.wav» (o «.mp3» / «.ogg») */
export function exportFileName(title: string, pattern: string, format: 'wav' | 'mp3' | 'ogg' = 'wav'): string {
  return safeFileName(`${title} - ${pattern}`, format === 'mp3' ? MP3_EXTENSION : format === 'ogg' ? OGG_EXTENSION : WAV_EXTENSION);
}
