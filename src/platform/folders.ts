/**
 * Carpetas para la ventana de guardado: lo que la plataforma le enseña. Solo en el escritorio; en
 * el navegador no hay (una página no puede listar carpetas) y se descarga.
 */

export type FolderErrorKind = 'notAllowed' | 'storageFull' | 'permissionDenied' | 'notFound' | 'readOnly' | 'exists' | 'other';

/** Un error de carpetas, con el motivo ya en español en `message`. */
export class FolderError extends Error {
  constructor(
    readonly kind: FolderErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'FolderError';
  }
}

export interface FolderEntry {
  name: string;
  kind: 'dir' | 'file';
}

export interface FolderListing {
  path: string;
  /** La carpeta de arriba; null en la raíz. */
  parent: string | null;
  /** Primero las carpetas y luego los archivos, por nombre; sin los ocultos. */
  entries: FolderEntry[];
}

export type PlaceKind = 'home' | 'desktop' | 'documents' | 'downloads' | 'music' | 'volume';

export interface Place {
  kind: PlaceKind;
  name: string;
  path: string;
}

export interface FolderPort {
  /** Inicio, Escritorio, Documentos, Descargas, Música y los discos, los que existan. */
  places(): Promise<Place[]>;
  /** Rechaza con un `FolderError`. */
  list(path: string): Promise<FolderListing>;
  /** Crea la carpeta y devuelve su ruta. Rechaza con un `FolderError`. */
  makeDir(parent: string, name: string): Promise<string>;
  /** Lo pregunta al sistema de archivos: en un disco sin mayúsculas, «a.wav» existe si existe «A.WAV». */
  exists(path: string): Promise<boolean>;
  join(dir: string, name: string): string;
}
