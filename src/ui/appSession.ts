import { playback } from '../audio/playback';
import { getLocale, strings } from '../i18n';
import type { FilePort, Host } from '../platform/files';
import { loadHost } from '../platform';
import { createAutosave } from '../song/autosave';
import { createSession } from '../song/session';
import { MAX_NOTES_PER_PATTERN } from '../song/file';
import { studioHooks, useStudio } from '../song/store';
import { commitEdits } from './commitEdits';
import { fileUi } from './fileUi';
import { installPackFiles, usePackDrag } from './packActions';
import { lastFolders } from './save/lastFolders';
import type { AskSave } from './save/saveTypes';
import { saveUi } from './save/saveUi';

let hostLoading: Promise<Host> | null = null;
/** La plataforma, que se carga la primera vez que hace falta; con ella la ventana de guardado sabe si hay carpetas. */
const host = () =>
  (hostLoading ??= loadHost().then((loaded) => {
    saveUi.setFolders(loaded.folders);
    return loaded;
  }));

/** Los archivos de la plataforma. */
export const files: FilePort = {
  open: async (kind) => (await host()).files.open(kind),
  save: async (text, name, handle) => (await host()).files.save(text, name, handle),
  openBinary: async (kind) => (await host()).files.openBinary(kind),
  writeTarget: async (target, bytes, mime) => (await host()).files.writeTarget(target, bytes, mime),
};

/**
 * La ventana de guardado, una vez se sabe la plataforma (en el escritorio, con carpetas). Recuerda
 * el último audio guardado: es el que Exportar propone la próxima vez.
 */
export const askSave: AskSave = async (request) => {
  await host();
  const target = await saveUi.ask(request);
  if (target?.format === 'wav' || target?.format === 'mp3' || target?.format === 'ogg') void lastFolders.setLastAudio(target.format);
  return target;
};

// Una edición que pasaría del límite de notas no se hace: se dice por qué.
studioHooks.onRefused = () => fileUi.notify(strings.roll.tooManyNotes(MAX_NOTES_PER_PATTERN.toLocaleString(getLocale())));

export const autosave = createAutosave({
  studio: useStudio,
  onRestore: (song, dirty) => session.restore(song, dirty),
  notify: fileUi.notify,
});

export const session = createSession({
  studio: useStudio,
  files,
  askSave,
  stopPlayback: playback.stop,
  commitEdits,
  askUnsaved: () => fileUi.askUnsaved(useStudio.getState().song.title),
  notify: fileUi.notify,
  discardAutosave: () => autosave.clear(),
});

/** El botón Exportar: la ventana con el último audio que se guardó (WAV la primera vez). */
export async function exportAudio(): Promise<void> {
  await session.exportAudio(await lastFolders.lastAudio());
}

/** Antes de mostrar nada: recupera lo autoguardado y empieza a autoguardar. */
export async function startAutosave(): Promise<void> {
  await autosave.restore();
  autosave.start();
  const flush = () => void autosave.flush();
  // Cambiar de pestaña solo vuelca: el campo que se escribe conserva el foco y lo escrito, que al
  // volver sigue ahí. (Lo escrito sin confirmar no está en la canción hasta que sale del campo.)
  document.addEventListener('visibilitychange', () => document.hidden && flush());
  // Al salir de verdad, lo que se está escribiendo solo entra en la canción al salir del campo:
  // primero eso, luego el volcado.
  const leave = () => {
    commitEdits();
    flush();
  };
  window.addEventListener('pagehide', leave);
  // En pagehide el documento ya se destruye y el navegador deja la escritura a medias: recargar
  // o cerrar justo después de editar perdía el cambio. En beforeunload la página sigue viva
  // mientras el navegador decide, y la escritura llega a terminar.
  window.addEventListener('beforeunload', leave);
}

/** Engancha el cierre de la ventana y los archivos que llegan de fuera. */
export async function attachHost(): Promise<void> {
  (await host()).attach({
    isDirty: () => {
      commitEdits();
      return useStudio.getState().dirty;
    },
    requestClose: () => session.requestClose(),
    beforeClose: async () => {
      // Lo pendiente del autoguardado y los guardados en curso, sin que uno estorbe al otro.
      await Promise.allSettled([autosave.flush(), session.settled()]);
    },
    openRequested: (file) => void session.openFile(file),
    openFailed: (reason) => fileUi.notify(strings.file.openFailedAny(reason)),
    packsDropped: (dropped) => void installPackFiles(dropped).then((messages) => fileUi.notify(messages.join(' '))),
    packDragging: (dragging) => usePackDrag.setState({ dragging }),
  });
}
