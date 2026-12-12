/** Lo que comparten la ventana de guardado y quien la abre (la sesión, Exportar, los paquetes). */

export type SaveFormat = 'song' | 'wav' | 'mp3' | 'pack';
export type SampleRate = 44100 | 48000;

export const SAVE_EXTENSIONS: Record<SaveFormat, string> = { song: 'pulso8', wav: 'wav', mp3: 'mp3', pack: 'pulso8pack' };

/** Para recordar la última carpeta: canción y paquete aparte, WAV y MP3 juntos. */
export type FolderMemory = 'song' | 'audio' | 'pack';

/** Dónde y cómo se guarda lo que se eligió en la ventana. */
export interface SaveTarget {
  format: SaveFormat;
  /** Con extensión, ya limpio. */
  fileName: string;
  /** Ruta absoluta en el escritorio; null en el navegador (se descarga). */
  path: string | null;
  /** Solo cuenta en WAV y MP3. */
  sampleRate: SampleRate;
}

export interface SaveRequest {
  formats: readonly SaveFormat[];
  initial: SaveFormat;
  /** Nombre propuesto, sin extensión, por formato. */
  names: Partial<Record<SaveFormat, string>>;
  /** El patrón no suena: WAV y MP3 no se pueden guardar. */
  audioDisabled: boolean;
  /**
   * Escribe el archivo. Avisa del progreso (0–1) si tarda. Rechaza con un mensaje en español si
   * falla; con la señal abortada deja de trabajar y no escribe.
   */
  perform(target: SaveTarget, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<void>;
}

/** Abre la ventana y espera: el destino en que se guardó, o null si se canceló. */
export type AskSave = (request: SaveRequest) => Promise<SaveTarget | null>;
