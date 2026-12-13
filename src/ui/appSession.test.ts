// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';
import type { Host, HostHooks } from '../platform/files';
import type { FolderPort } from '../platform/folders';

const hooks = vi.hoisted(() => ({ current: null as HostHooks | null }));
/** Las carpetas que da la plataforma falsa. */
const folders = vi.hoisted(() => ({ join: (dir: string, name: string) => `${dir}/${name}` }) as unknown as FolderPort);
/** IndexedDB falso para el último audio. */
const idb = vi.hoisted(() => new Map<string, unknown>());
vi.mock('idb-keyval', () => ({
  get: async (key: string) => idb.get(key),
  set: async (key: string, value: unknown) => void idb.set(key, value),
  del: async (key: string) => void idb.delete(key),
}));
vi.mock('../audio/playback', () => ({ playback: { stop: vi.fn() } }));
vi.mock('../platform', () => ({
  loadHost: async (): Promise<Host> => ({
    files: { open: async () => null, save: async () => {}, openBinary: async () => null, writeTarget: async () => null },
    folders,
    attach: (given) => {
      hooks.current = given;
      return () => {};
    },
  }),
}));

const { askSave, attachHost, autosave, exportAudio, session, startAutosave } = await import('./appSession');
const { useSaveUi } = await import('./save/saveUi');
const { AUDIO_KEY } = await import('./save/lastFolders');
const { useStudio } = await import('../song/store');
const { createSong } = await import('../song/factory');

beforeEach(async () => {
  useStudio.getState().replaceSong(createSong());
  await attachHost();
});

test('al cargar la plataforma, la ventana de guardado recibe sus carpetas', () => {
  expect(useSaveUi.getState().folders).toBe(folders);
});

/** Responde la ventana de guardado abierta con un destino de ese formato. */
async function answerWindow(format: 'song' | 'wav' | 'mp3' | null) {
  await vi.waitFor(() => expect(useSaveUi.getState().pending).not.toBeNull());
  useSaveUi
    .getState()
    .pending!.resolve(format === null ? null : { format, fileName: `a.${format}`, path: `/m/a.${format}`, sampleRate: 44100 });
}

test('Exportar propone WAV la primera vez y luego el último audio guardado', async () => {
  idb.clear();
  const opened = vi.spyOn(session, 'exportAudio').mockResolvedValue(false);
  await exportAudio();
  expect(opened).toHaveBeenLastCalledWith('wav');
  const request = { formats: ['song', 'wav', 'mp3'], initial: 'wav', names: {}, audioDisabled: false, perform: async () => {} } as const;
  const saving = askSave(request);
  await answerWindow('mp3');
  await saving;
  await vi.waitFor(() => expect(idb.get(AUDIO_KEY)).toBe('mp3'));
  await exportAudio();
  expect(opened).toHaveBeenLastCalledWith('mp3');
  // Guardar la canción o cancelar no cambia el audio recordado.
  for (const format of ['song', null] as const) {
    const again = askSave(request);
    await answerWindow(format);
    await again;
  }
  expect(idb.get(AUDIO_KEY)).toBe('mp3');
  opened.mockRestore();
});

test('isDirty confirma antes el campo que se está escribiendo', () => {
  document.body.innerHTML = '<input id="f" />';
  const field = document.getElementById('f') as HTMLInputElement;
  field.addEventListener('blur', () => useStudio.getState().edit((song) => void (song.bpm = 99)));
  field.focus();
  expect(hooks.current!.isDirty()).toBe(true);
});

test('beforeClose vuelca el autoguardado y espera a los guardados en curso', async () => {
  const flush = vi.spyOn(autosave, 'flush').mockResolvedValue();
  let finished = false;
  const settled = vi.spyOn(session, 'settled').mockImplementation(
    () => new Promise<void>((resolve) => setTimeout(() => ((finished = true), resolve()), 20)),
  );
  await hooks.current!.beforeClose();
  expect(flush).toHaveBeenCalled();
  expect(settled).toHaveBeenCalled();
  expect(finished).toBe(true);
});

test('beforeClose no falla aunque el autoguardado falle', async () => {
  vi.spyOn(autosave, 'flush').mockRejectedValue(new Error('x'));
  vi.spyOn(session, 'settled').mockResolvedValue();
  await expect(hooks.current!.beforeClose()).resolves.toBeUndefined();
});

test('al salir de la página se vuelca el autoguardado ya en beforeunload, que es cuando el navegador aún lo termina', async () => {
  // En pagehide el documento se destruye y la escritura queda a medias (lo comprueba e2e/primer-loop.spec.ts).
  vi.spyOn(autosave, 'restore').mockResolvedValue('none');
  vi.spyOn(autosave, 'start').mockImplementation(() => {});
  const flush = vi.spyOn(autosave, 'flush').mockResolvedValue();
  await startAutosave();
  window.dispatchEvent(new Event('beforeunload'));
  expect(flush).toHaveBeenCalledTimes(1);
});

test('al salir de la página (beforeunload y pagehide) se confirma antes el campo que se está escribiendo y luego se vuelca', async () => {
  vi.spyOn(autosave, 'restore').mockResolvedValue('none');
  vi.spyOn(autosave, 'start').mockImplementation(() => {});
  const order: string[] = [];
  vi.spyOn(autosave, 'flush').mockImplementation(async () => void order.push('flush'));
  await startAutosave();
  document.body.innerHTML = '<input id="f" />';
  const field = document.getElementById('f') as HTMLInputElement;
  field.addEventListener('blur', () => order.push('commit'));
  for (const type of ['beforeunload', 'pagehide']) {
    order.length = 0;
    field.focus();
    window.dispatchEvent(new Event(type));
    // (startAutosave de pruebas anteriores dejó otros grupos de oyentes: puede haber varios volcados.)
    expect(order[0], type).toBe('commit');
    expect(order.filter((x) => x === 'commit'), type).toHaveLength(1);
    expect(order, type).toContain('flush');
  }
});

test('al cambiar de pestaña se vuelca sin quitarle el foco al campo que se está escribiendo', async () => {
  vi.spyOn(autosave, 'restore').mockResolvedValue('none');
  vi.spyOn(autosave, 'start').mockImplementation(() => {});
  const flush = vi.spyOn(autosave, 'flush').mockResolvedValue();
  await startAutosave();
  document.body.innerHTML = '<input id="f" />';
  const field = document.getElementById('f') as HTMLInputElement;
  const blurred = vi.fn();
  field.addEventListener('blur', blurred);
  const before = useStudio.getState();
  field.focus();
  try {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(flush).toHaveBeenCalled();
    expect(blurred).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
    expect(useStudio.getState().canUndo).toBe(before.canUndo);
  } finally {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  }
});
