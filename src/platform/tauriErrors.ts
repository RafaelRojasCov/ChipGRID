import { strings } from '../i18n';
import { FolderError, type FolderErrorKind } from './folders';

type WriteErrorKind = keyof typeof strings.file.writeErrors;

/** Un error cuyo mensaje ya está en español. */
class SpanishError extends Error {}

/** Un error de Tauri hecho texto en español: los conocidos traducidos, el resto con una explicación delante. */
export function describeError(error: unknown): string {
  if (error instanceof SpanishError) return error.message;
  if (typeof error === 'object' && error !== null && 'kind' in error) {
    const { kind, message } = error as { kind: unknown; message?: unknown };
    if (typeof kind === 'string' && kind in strings.file.writeErrors) return strings.file.writeErrors[kind as WriteErrorKind];
    if (typeof message === 'string' && message) return strings.file.systemError(message);
  }
  const detail = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return detail ? strings.file.systemError(detail) : strings.file.unknownError;
}

/** Corre una llamada a Tauri; si falla, lanza un Error con el motivo en español. */
export async function inSpanish<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw new SpanishError(describeError(error));
  }
}

const KINDS: readonly FolderErrorKind[] = ['notAllowed', 'storageFull', 'permissionDenied', 'notFound', 'readOnly', 'exists', 'other'];

/** Un rechazo de Tauri (`SaveError`) hecho `FolderError`: el kind conocido y el texto en español. */
export function toFolderError(error: unknown): FolderError {
  const raw = typeof error === 'object' && error !== null && 'kind' in error ? (error as { kind: unknown }).kind : undefined;
  const kind = KINDS.find((known) => known === raw) ?? 'other';
  return new FolderError(kind, describeError(error));
}
