import { LEGACY_FILE_EXTENSION, LEGACY_PACK_EXTENSION, safeFileName } from '../../platform/files';
import { SAVE_EXTENSIONS, type SaveFormat } from './saveTypes';

const KNOWN = new Set<string>([...Object.values(SAVE_EXTENSIONS), LEGACY_FILE_EXTENSION, LEGACY_PACK_EXTENSION]);
/** «.wav» al final de un nombre. */
const EXTENSION = /\.([^.]+)$/;

/**
 * El nombre escrito hecho nombre de archivo del formato: si ya termina en una de las cuatro
 * extensiones (sin mirar mayúsculas), se cambia por la del formato en lugar de repetirla.
 * «Aventura.wav» en MP3 da «Aventura.mp3»; «v1.2» en WAV, «v1.2.wav».
 */
export function finalFileName(typed: string, format: SaveFormat): string {
  const text = typed.trim();
  const found = EXTENSION.exec(text);
  const base = found && KNOWN.has(found[1]!.toLowerCase()) ? text.slice(0, -found[0].length) : text;
  return safeFileName(base, SAVE_EXTENSIONS[format]);
}

/** «Aventura» de «Aventura.wav» si el archivo es del formato; null si es de otro. */
export function baseNameOf(fileName: string, format: SaveFormat): string | null {
  const suffix = `.${SAVE_EXTENSIONS[format]}`;
  if (fileName.length <= suffix.length || !fileName.toLowerCase().endsWith(suffix)) return null;
  return fileName.slice(0, -suffix.length);
}
