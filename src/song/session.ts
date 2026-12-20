import type { StoreApi } from 'zustand/vanilla';
import { prepareExport } from '../audio/exportClient';
import { getPlayMode } from '../audio/playMode';
import { strings } from '../i18n';
import { exportFileName, type FilePort, type OpenedFile, songFileName } from '../platform/files';
import { audioPerformer, songPerformer } from '../ui/save/performers';
import type { AskSave, SaveFormat, SaveRequest } from '../ui/save/saveTypes';
import { createSong } from './factory';
import { parseSong, serializeSong } from './file';
import type { StudioState } from './store';
import type { Song } from './types';

export type UnsavedChoice = 'save' | 'discard' | 'cancel';

export interface SessionDeps {
  studio: Pick<StoreApi<StudioState>, 'getState'>;
  files: FilePort;
  /** La ventana de guardado: dónde y en qué formato; null si se canceló. */
  askSave: AskSave;
  stopPlayback(): void;
  /** Confirma el texto que se está escribiendo, para que entre en lo que se guarda. */
  commitEdits(): void;
  /** Pregunta Guardar, No guardar o Cancelar. */
  askUnsaved(): Promise<UnsavedChoice>;
  notify(message: string): void;
  /** Se cierra sin guardar: el autoguardado ya no sirve. */
  discardAutosave(): void | Promise<void>;
}

function reasonOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return typeof error === 'string' && error ? error : strings.file.unknownError;
}

/** Lo que ofrece la ventana: todo, o solo la canción cuando hay que guardarla para seguir (cerrar, Nueva, Abrir). */
const EVERYTHING: readonly SaveFormat[] = ['song', 'wav', 'mp3', 'ogg'];
const SONG_ONLY: readonly SaveFormat[] = ['song'];

/** Cómo se guarda: si `always`, siempre con la ventana; si no, solo cuando la canción aún no tiene archivo. */
interface SaveMode {
  always: boolean;
  formats: readonly SaveFormat[];
  initial: SaveFormat;
}

/** «Aventura» de «Aventura.chipgrid»: la ventana enseña la extensión aparte. */
const withoutExtension = (fileName: string) => fileName.slice(0, fileName.lastIndexOf('.'));

/** Guardar, abrir y crear canciones. Sin React: lo usa la interfaz y lo prueban los tests. */
export function createSession(deps: SessionDeps) {
  const { studio, files } = deps;
  /** Dónde se guardó o de dónde se abrió la canción actual; null si aún no tiene archivo. */
  let handle: unknown = null;
  let saves: Promise<unknown> = Promise.resolve();
  /** Sube cada vez que se pone otra canción: un guardado de la anterior ya no puede tocar nada. */
  let generation = 0;
  /** Hay una pregunta o una apertura a medias: no se empieza otra. */
  let busy = false;

  async function writeSong(mode: SaveMode, requested: number): Promise<boolean> {
    // Pedido para otra canción que ya no está: no hay nada que guardar.
    if (requested !== generation) return false;
    deps.commitEdits();
    // Lo que se guarda y lo que se da por guardado es esta misma canción.
    const { song, selectedPatternId } = studio.getState();
    const text = serializeSong(song);

    if (!mode.always && handle !== null) {
      // Ya tiene archivo: se escribe ahí, sin ventana.
      try {
        await files.save(text, songFileName(song.title), handle);
      } catch (error) {
        if (requested === generation) deps.notify(strings.file.saveFailed(reasonOf(error)));
        return false;
      }
      // La canción cambió mientras se escribía: ese archivo no es el de la actual.
      if (requested !== generation) return false;
      studio.getState().markSaved(song);
      return true;
    }

    let written: unknown = null;
    const plan = prepareExport(song, selectedPatternId);
    const songAvailable = song.arrangement.length > 0;
    const pattern = song.patterns.find((p) => p.id === selectedPatternId);
    // Un solo ejecutor de audio por petición: así un reintento reutiliza lo calculado.
    const audio = audioPerformer((scope) => prepareExport(song, selectedPatternId, scope), files);
    const audioName = pattern ? withoutExtension(exportFileName(song.title, pattern.name)) : undefined;
    const initialScope = songAvailable && getPlayMode() === 'song' ? 'song' : 'pattern';
    const songName = withoutExtension(songFileName(song.title));
    const request: SaveRequest = {
      formats: mode.formats,
      initial: mode.initial,
      names: { song: withoutExtension(songFileName(song.title)), wav: audioName, mp3: audioName, ogg: audioName },
      audioDisabled: 'error' in plan,
      scope: { initial: initialScope, songAvailable, songName },
      perform(target, onProgress, signal) {
        if (target.format === 'song') return songPerformer(text, files, (next) => (written = next))(target, onProgress, signal);
        return audio(target, onProgress, signal);
      },
    };
    const target = await deps.askSave(request);
    if (target === null) return false;
    if (target.format !== 'song') {
      // Un WAV o un MP3 no es la canción: ni la da por guardada ni cambia su archivo.
      deps.notify(strings.export.saved(target.fileName));
      return false;
    }
    if (requested !== generation) return false;
    handle = written;
    studio.getState().markSaved(song);
    return true;
  }

  /** Los guardados se hacen de uno en uno, en el orden pedido. */
  function save(mode: SaveMode): Promise<boolean> {
    const requested = generation;
    const run = saves.then(() => writeSong(mode, requested));
    saves = run.catch(() => {});
    return run;
  }

  /** Para seguir con lo que se iba a hacer solo vale guardar la canción. */
  const saveToGoOn = () => save({ always: false, formats: SONG_ONLY, initial: 'song' });

  /** ¿Se puede seguir con lo que iba a reemplazar la canción? Pregunta si hay cambios. */
  async function canReplace(): Promise<boolean> {
    deps.commitEdits();
    if (!studio.getState().dirty) return true;
    const choice = await deps.askUnsaved();
    if (choice === 'cancel') return false;
    if (choice === 'discard') return true;
    if (!(await saveToGoOn())) return false;
    // Si algo cambió mientras se guardaba, esos cambios no están en el archivo.
    return !studio.getState().dirty;
  }

  /** Corre `action` si no hay otra pregunta abierta. */
  async function exclusive<T>(action: () => Promise<T>, otherwise: T): Promise<T> {
    if (busy) return otherwise;
    busy = true;
    try {
      return await action();
    } finally {
      busy = false;
    }
  }

  function replace(song: Song, next: unknown, dirty = false): void {
    generation += 1;
    deps.stopPlayback();
    handle = next;
    studio.getState().replaceSong(song, { dirty });
  }

  async function loadFile(file: OpenedFile): Promise<void> {
    const parsed = parseSong(file.text);
    if (!parsed.ok) {
      deps.notify(parsed.reason === 'newer' ? strings.file.newer(file.name) : strings.file.damaged(file.name));
      return;
    }
    if (!(await canReplace())) return;
    replace(parsed.song, file.handle);
  }

  return {
    /** Cmd+S: en su archivo si lo tiene; si no, la ventana. */
    save: () => save({ always: false, formats: EVERYTHING, initial: 'song' }),

    /** Termina cuando acaban los guardados en curso (sirve a quien va a cerrar). */
    settled: () => saves.then(() => {}),
    saveAs: () => save({ always: true, formats: EVERYTHING, initial: 'song' }),

    /** El botón Exportar: la ventana con ese audio elegido. */
    exportAudio: (initial: 'wav' | 'mp3' | 'ogg') => save({ always: true, formats: EVERYTHING, initial }),

    newSong: () =>
      exclusive(async () => {
        if (await canReplace()) replace(createSong(), null);
      }, undefined),

    open: () =>
      exclusive(async () => {
        let file: OpenedFile | null;
        try {
          file = await files.open();
        } catch (error) {
          deps.notify(strings.file.openFailedAny(reasonOf(error)));
          return;
        }
        if (file) await loadFile(file);
      }, undefined),

    /** Un archivo que llega de fuera, ya leído (doble clic en el sistema). */
    openFile: (file: OpenedFile) => exclusive(() => loadFile(file), undefined),

    /** Para el cierre de la ventana: true si se puede cerrar. */
    requestClose: () =>
      exclusive(async () => {
        deps.commitEdits();
        if (!studio.getState().dirty) return true;
        const choice = await deps.askUnsaved();
        if (choice === 'cancel') return false;
        if (choice === 'save') return (await saveToGoOn()) && !studio.getState().dirty;
        await deps.discardAutosave();
        return true;
      }, false),

    /** Pone la canción rescatada del autoguardado. */
    restore: (song: Song, dirty: boolean) => replace(song, null, dirty),
  };
}

export type Session = ReturnType<typeof createSession>;
