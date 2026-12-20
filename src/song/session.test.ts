import { beforeEach, describe, expect, test, vi } from 'vitest';
import { strings } from '../i18n';
import type { FilePort } from '../platform/files';
import type { AskSave, SaveTarget } from '../ui/save/saveTypes';
import { createNote, createSong } from './factory';
import { createSession, type UnsavedChoice } from './session';
import { serializeSong } from './file';
import { createStudioStore } from './store';

/** El cálculo del audio, contado: lo demás de exportClient es lo de verdad. */
const render = vi.hoisted(() => ({ started: 0 }));
vi.mock('../audio/exportClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../audio/exportClient')>()),
  loadWasmBytes: async () => new ArrayBuffer(8),
  startExport: () => {
    render.started++;
    return { result: Promise.resolve(new Uint8Array([1, 2, 3])), cancel: () => {} };
  },
}));

/** Una promesa que se resuelve a mano, para controlar cuánto tarda un guardado. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lo que la ventana elige para guardar la canción. */
const songTarget = (fileName = 'Sin título.chipgrid'): SaveTarget => ({
  format: 'song',
  fileName,
  path: `/docs/${fileName}`,
  sampleRate: 44100,
});
const audioTarget = (format: 'wav' | 'mp3'): SaveTarget => ({
  format,
  fileName: `Sin título - Patrón 1.${format}`,
  path: `/música/Sin título - Patrón 1.${format}`,
  sampleRate: 48000,
});

function setup() {
  const studio = createStudioStore(createSong());
  const files = {
    open: vi.fn<FilePort['open']>(async () => null),
    save: vi.fn<FilePort['save']>(async () => {}),
    openBinary: vi.fn<FilePort['openBinary']>(async () => null),
    // En el escritorio, el handle de lo guardado es su ruta.
    writeTarget: vi.fn<FilePort['writeTarget']>(async (target) => target.path),
  };
  /** Lo que se elige en la ventana; null = Cancelar. */
  let pick: SaveTarget | null = songTarget();
  /**
   * La ventana de guardado: con la canción escribe como lo haría la de verdad (llama a `perform`);
   * con un audio solo responde, sin calcular nada.
   */
  const askSave = vi.fn<AskSave>(async (request) => {
    const target = pick;
    if (target?.format === 'song') await request.perform(target, () => {}, new AbortController().signal);
    return target;
  });
  let choice: UnsavedChoice = 'cancel';
  const askUnsaved = vi.fn(async () => choice);
  const stopPlayback = vi.fn();
  const commitEdits = vi.fn();
  const notify = vi.fn();
  const discardAutosave = vi.fn();
  const session = createSession({
    studio,
    files,
    askSave,
    stopPlayback,
    commitEdits,
    askUnsaved,
    notify,
    discardAutosave,
  });
  const edit = () =>
    studio.getState().edit((song) => {
      song.title = `${song.title}!`;
    });
  return {
    studio,
    files,
    session,
    askSave,
    askUnsaved,
    stopPlayback,
    commitEdits,
    notify,
    discardAutosave,
    edit,
    answer: (next: UnsavedChoice) => void (choice = next),
    /** Lo que se elegirá en la ventana la próxima vez. */
    choose: (next: SaveTarget | null) => void (pick = next),
    /** La última petición que recibió la ventana. */
    request: () => askSave.mock.lastCall![0],
    state: () => studio.getState(),
  };
}

const other = () => {
  const song = createSong();
  song.title = 'Otra';
  song.patterns[0]!.notes.push(createNote({ trackId: song.tracks[0]!.id, start: 0, length: 24, pitch: 60 }));
  return song;
};
const file = (text: string, name = 'otra.chipgrid') => ({ name, text, handle: `h-${name}` });

describe('abrir', () => {
  test('cancelar no cambia nada', async () => {
    const t = setup();
    t.edit();
    const before = t.state().song;
    await t.session.open();
    expect(t.state().song).toBe(before);
    expect(t.state().dirty).toBe(true);
    expect(t.notify).not.toHaveBeenCalled();
    expect(t.askUnsaved).not.toHaveBeenCalled();
  });

  test('un archivo dañado muestra un mensaje y conserva la canción actual', async () => {
    const t = setup();
    const before = t.state().song;
    t.files.open.mockResolvedValue(file('{ esto no es una canción'));
    await t.session.open();
    expect(t.state().song).toBe(before);
    expect(t.notify).toHaveBeenCalledWith(expect.stringContaining('está dañado'));
    expect(t.notify).toHaveBeenCalledWith(expect.stringContaining('otra.chipgrid'));
    expect(t.askUnsaved).not.toHaveBeenCalled();
    expect(t.stopPlayback).not.toHaveBeenCalled();
  });

  test('un archivo de una versión más nueva lo dice', async () => {
    const t = setup();
    const before = t.state().song;
    t.files.open.mockResolvedValue(file(JSON.stringify({ format: 'chipgrid', version: 5 })));
    await t.session.open();
    expect(t.state().song).toBe(before);
    expect(t.notify).toHaveBeenCalledWith(expect.stringContaining('versión más nueva de ChipGRID'));
  });

  test('un fallo al leer muestra el motivo y no cambia nada', async () => {
    const t = setup();
    const before = t.state().song;
    t.files.open.mockRejectedValue(new Error('permiso denegado'));
    await t.session.open();
    expect(t.state().song).toBe(before);
    expect(t.notify).toHaveBeenCalledWith(expect.stringContaining('permiso denegado'));
  });

  test('abre la canción, la deja limpia, para el sonido y recuerda el archivo', async () => {
    const t = setup();
    const song = other();
    t.files.open.mockResolvedValue(file(serializeSong(song)));
    await t.session.open();
    expect(t.state().song).toEqual(song);
    expect(t.state().dirty).toBe(false);
    expect(t.stopPlayback).toHaveBeenCalled();
    // Guardar enseguida usa el archivo abierto sin preguntar.
    await t.session.save();
    expect(t.files.save).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'h-otra.chipgrid');
    expect(t.askSave).not.toHaveBeenCalled();
  });

  test('con cambios pregunta, y Cancelar deja todo como estaba', async () => {
    const t = setup();
    t.edit();
    const before = t.state().song;
    t.files.open.mockResolvedValue(file(serializeSong(other())));
    t.answer('cancel');
    await t.session.open();
    expect(t.askUnsaved).toHaveBeenCalledTimes(1);
    expect(t.state().song).toBe(before);
    expect(t.askSave).not.toHaveBeenCalled();
    expect(t.stopPlayback).not.toHaveBeenCalled();
  });

  test('«No guardar» abre sin guardar', async () => {
    const t = setup();
    t.edit();
    t.files.open.mockResolvedValue(file(serializeSong(other())));
    t.answer('discard');
    await t.session.open();
    expect(t.state().song.title).toBe('Otra');
    expect(t.askSave).not.toHaveBeenCalled();
  });

  test('«Guardar» guarda y luego abre', async () => {
    const t = setup();
    t.edit();
    t.files.open.mockResolvedValue(file(serializeSong(other())));
    t.answer('save');
    await t.session.open();
    expect(t.askSave).toHaveBeenCalledTimes(1);
    expect(t.files.writeTarget).toHaveBeenCalledTimes(1);
    expect(t.state().song.title).toBe('Otra');
  });

  test('si guardar desde la pregunta se cancela, no sigue abriendo', async () => {
    const t = setup();
    t.edit();
    const before = t.state().song;
    t.files.open.mockResolvedValue(file(serializeSong(other())));
    t.choose(null);
    t.answer('save');
    await t.session.open();
    expect(t.state().song).toBe(before);
    expect(t.state().dirty).toBe(true);
  });

  test('si guardar desde la pregunta falla, no sigue abriendo', async () => {
    const t = setup();
    // Con archivo, guardar escribe sin ventana: el fallo se dice en un aviso.
    await t.session.openFile(file(serializeSong(other())));
    t.edit();
    const before = t.state().song;
    t.files.open.mockResolvedValue(file(serializeSong(createSong()), 'tercera.chipgrid'));
    t.files.save.mockRejectedValue(new Error('disco lleno'));
    t.answer('save');
    await t.session.open();
    expect(t.state().song).toBe(before);
    expect(t.state().dirty).toBe(true);
    expect(t.notify).toHaveBeenCalledWith(expect.stringContaining('disco lleno'));
  });

  test('un archivo dañado no pregunta por los cambios', async () => {
    const t = setup();
    t.edit();
    t.files.open.mockResolvedValue(file('[]'));
    await t.session.open();
    expect(t.askUnsaved).not.toHaveBeenCalled();
  });

  test('un archivo que llega de fuera (doble clic) pasa por la misma pregunta', async () => {
    const t = setup();
    t.edit();
    t.answer('cancel');
    await t.session.openFile(file(serializeSong(other())));
    expect(t.askUnsaved).toHaveBeenCalledTimes(1);
    expect(t.state().song.title).not.toBe('Otra');
    t.answer('discard');
    await t.session.openFile(file(serializeSong(other())));
    expect(t.state().song.title).toBe('Otra');
  });
});

describe('nueva', () => {
  test('da una canción nueva, limpia, y para el sonido', async () => {
    const t = setup();
    await t.session.newSong();
    expect(t.state().song.title).toBe('Sin título');
    expect(t.state().dirty).toBe(false);
    expect(t.stopPlayback).toHaveBeenCalled();
  });

  test('con cambios pregunta; Cancelar la deja como estaba', async () => {
    const t = setup();
    t.edit();
    const before = t.state().song;
    t.answer('cancel');
    await t.session.newSong();
    expect(t.askUnsaved).toHaveBeenCalledTimes(1);
    expect(t.state().song).toBe(before);
  });

  test('olvida el archivo: el primer guardado vuelve a preguntar', async () => {
    const t = setup();
    await t.session.save();
    await t.session.save();
    expect(t.askSave).toHaveBeenCalledTimes(1);
    expect(t.files.save.mock.calls[0]![2]).toBe('/docs/Sin título.chipgrid');
    await t.session.newSong();
    await t.session.save();
    expect(t.askSave).toHaveBeenCalledTimes(2);
    expect(t.files.save).toHaveBeenCalledTimes(1);
  });
});

describe('la ventana de guardado', () => {
  test('Cmd+S con archivo escribe sin preguntar', async () => {
    const t = setup();
    await t.session.openFile(file(serializeSong(other())));
    t.edit();
    expect(await t.session.save()).toBe(true);
    expect(t.askSave).not.toHaveBeenCalled();
    expect(t.files.save).toHaveBeenCalledWith(expect.any(String), 'Otra!.chipgrid', 'h-otra.chipgrid');
    expect(t.state().dirty).toBe(false);
  });

  test('Cmd+S sin archivo y Guardar como ofrecen canción, WAV y MP3', async () => {
    const t = setup();
    await t.session.save();
    expect(t.request()).toMatchObject({ formats: ['song', 'wav', 'mp3', 'ogg'], initial: 'song' });
    await t.session.saveAs();
    expect(t.askSave).toHaveBeenCalledTimes(2);
    expect(t.request()).toMatchObject({ formats: ['song', 'wav', 'mp3', 'ogg'], initial: 'song' });
  });

  test('propone los nombres de hoy, sin la extensión', async () => {
    const t = setup();
    t.edit();
    await t.session.saveAs();
    const pattern = t.state().song.patterns[0]!.name;
    expect(t.request().names).toEqual({
      song: 'Sin título!',
      wav: `Sin título! - ${pattern}`,
      mp3: `Sin título! - ${pattern}`,
      ogg: `Sin título! - ${pattern}`,
    });
  });

  test('sin nada que suene, WAV y MP3 no se pueden guardar', async () => {
    const t = setup();
    await t.session.saveAs();
    expect(t.request().audioDisabled).toBe(true);
    t.state().replaceSong(other());
    await t.session.saveAs();
    expect(t.request().audioDisabled).toBe(false);
  });

  test('Exportar propone el audio que se le pida, con todos los formatos', async () => {
    const t = setup();
    t.choose(null);
    await t.session.exportAudio('mp3');
    expect(t.request()).toMatchObject({ formats: ['song', 'wav', 'mp3', 'ogg'], initial: 'mp3' });
    await t.session.exportAudio('wav');
    expect(t.request()).toMatchObject({ initial: 'wav' });
  });

  test('guardar desde la pregunta de cambios ofrece solo canción', async () => {
    for (const action of ['requestClose', 'newSong', 'open'] as const) {
      const t = setup();
      t.edit();
      t.files.open.mockResolvedValue(file(serializeSong(other())));
      t.answer('save');
      t.choose(null);
      await t.session[action]();
      expect(t.askSave, action).toHaveBeenCalledTimes(1);
      expect(t.request(), action).toMatchObject({ formats: ['song'], initial: 'song' });
    }
  });

  test('guardar la canción quita el punto y recuerda el archivo', async () => {
    const t = setup();
    t.edit();
    const song = t.state().song;
    t.choose(songTarget('Aventura.chipgrid'));
    expect(await t.session.saveAs()).toBe(true);
    expect(t.state().dirty).toBe(false);
    const [target, bytes, mime] = t.files.writeTarget.mock.calls[0]!;
    expect(target.path).toBe('/docs/Aventura.chipgrid');
    expect(new TextDecoder().decode(bytes)).toBe(serializeSong(song));
    expect(mime).toBe('application/json');
    // El siguiente Cmd+S escribe en ese archivo, sin ventana.
    t.edit();
    await t.session.save();
    expect(t.askSave).toHaveBeenCalledTimes(1);
    expect(t.files.save).toHaveBeenCalledWith(expect.any(String), expect.any(String), '/docs/Aventura.chipgrid');
    expect(t.state().dirty).toBe(false);
  });

  test('si escribir el audio falla, reintentar con la misma petición no lo calcula otra vez', async () => {
    const t = setup();
    await t.session.openFile(file(serializeSong(other())));
    render.started = 0;
    t.files.writeTarget.mockRejectedValueOnce(new Error('disco lleno'));
    t.choose(audioTarget('wav'));
    await t.session.saveAs();
    const { perform } = t.request();
    const signal = new AbortController().signal;
    await expect(perform(audioTarget('wav'), () => {}, signal)).rejects.toThrow('disco lleno');
    const retry = { ...audioTarget('wav'), path: '/otra/Aventura.wav' };
    await perform(retry, () => {}, signal);
    expect(render.started).toBe(1);
    expect(t.files.writeTarget).toHaveBeenLastCalledWith(retry, new Uint8Array([1, 2, 3]), 'audio/wav');
  });

  test('guardar un WAV o MP3 no quita el punto ni cambia el archivo', async () => {
    for (const format of ['wav', 'mp3'] as const) {
      const t = setup();
      await t.session.openFile(file(serializeSong(other())));
      t.edit();
      t.choose(audioTarget(format));
      expect(await t.session.saveAs()).toBe(false);
      expect(t.state().dirty, format).toBe(true);
      expect(t.notify, format).toHaveBeenCalledWith(strings.export.saved(`Sin título - Patrón 1.${format}`));
      // Cmd+S sigue escribiendo en el archivo de la canción.
      await t.session.save();
      expect(t.files.save, format).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'h-otra.chipgrid');
      expect(t.askSave, format).toHaveBeenCalledTimes(1);
    }
  });

  test('cancelar la ventana deja todo igual', async () => {
    const t = setup();
    await t.session.openFile(file(serializeSong(other())));
    t.edit();
    t.choose(null);
    expect(await t.session.saveAs()).toBe(false);
    expect(t.state().dirty).toBe(true);
    expect(t.notify).not.toHaveBeenCalled();
    expect(t.files.writeTarget).not.toHaveBeenCalled();
    await t.session.save();
    expect(t.files.save).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'h-otra.chipgrid');
  });
});

describe('guardar', () => {
  /** Una canción que ya tiene archivo y cambios: guardar escribe sin ventana. */
  async function withFile() {
    const t = setup();
    await t.session.openFile(file(serializeSong(other())));
    t.edit();
    return t;
  }

  test('deja la canción limpia y guarda el texto serializado', async () => {
    const t = await withFile();
    const song = t.state().song;
    expect(await t.session.save()).toBe(true);
    expect(t.state().dirty).toBe(false);
    expect(t.files.save).toHaveBeenCalledWith(serializeSong(song), 'Otra!.chipgrid', 'h-otra.chipgrid');
  });

  test('confirma el texto que se está escribiendo antes de guardar', async () => {
    const t = setup();
    t.commitEdits.mockImplementation(() => t.edit());
    await t.session.save();
    expect(new TextDecoder().decode(t.files.writeTarget.mock.calls[0]![1])).toContain('Sin título!');
    expect(t.state().dirty).toBe(false);
  });

  test('si falla, sigue sin guardar y dice el motivo', async () => {
    const t = await withFile();
    t.files.save.mockRejectedValue(new Error('sin espacio'));
    expect(await t.session.save()).toBe(false);
    expect(t.state().dirty).toBe(true);
    expect(t.notify).toHaveBeenCalledWith(expect.stringContaining('sin espacio'));
  });

  test('si el motivo no es un Error, lo muestra igualmente', async () => {
    const t = await withFile();
    t.files.save.mockRejectedValue('ruta no permitida');
    await t.session.save();
    expect(t.notify).toHaveBeenCalledWith(expect.stringContaining('ruta no permitida'));
  });

  test('sin ningún motivo, lo dice en español', async () => {
    const t = await withFile();
    t.files.save.mockRejectedValue(undefined);
    await t.session.save();
    expect(t.notify).toHaveBeenCalledWith(strings.file.saveFailed(strings.file.unknownError));
  });

  test('si se cancela, sigue sin guardar y no dice nada', async () => {
    const t = setup();
    t.edit();
    t.choose(null);
    expect(await t.session.save()).toBe(false);
    expect(t.state().dirty).toBe(true);
    expect(t.notify).not.toHaveBeenCalled();
  });

  test('lo editado mientras se guarda sigue sin guardar', async () => {
    const t = await withFile();
    const slow = deferred<void>();
    t.files.save.mockReturnValue(slow.promise);
    const saving = t.session.save();
    await vi.waitFor(() => expect(t.files.save).toHaveBeenCalled());
    t.edit();
    slow.resolve();
    await saving;
    expect(t.state().dirty).toBe(true);
  });

  test('lo editado mientras la ventana está abierta sigue sin guardar', async () => {
    const t = setup();
    t.edit();
    const answer = deferred<SaveTarget | null>();
    t.askSave.mockImplementationOnce(async (request) => {
      const target = await answer.promise;
      await request.perform(target!, () => {}, new AbortController().signal);
      return target;
    });
    const saving = t.session.save();
    await vi.waitFor(() => expect(t.askSave).toHaveBeenCalled());
    t.edit();
    answer.resolve(songTarget());
    expect(await saving).toBe(true);
    expect(t.state().dirty).toBe(true);
  });

  test('dos guardados a la vez no se mezclan', async () => {
    const t = setup();
    t.edit();
    const answer = deferred<SaveTarget | null>();
    t.askSave.mockImplementationOnce(async (request) => {
      const target = await answer.promise;
      await request.perform(target!, () => {}, new AbortController().signal);
      return target;
    });
    const a = t.session.save();
    const b = t.session.save();
    await vi.waitFor(() => expect(t.askSave).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(t.askSave).toHaveBeenCalledTimes(1);
    answer.resolve(songTarget('Primero.chipgrid'));
    await Promise.all([a, b]);
    // El segundo ya conoce el archivo del primero y no vuelve a preguntar.
    expect(t.askSave).toHaveBeenCalledTimes(1);
    expect(t.files.save.mock.calls[0]![2]).toBe('/docs/Primero.chipgrid');
  });

  test('un guardado que falla no bloquea los siguientes', async () => {
    const t = await withFile();
    t.files.save.mockRejectedValueOnce(new Error('x'));
    await t.session.save();
    expect(await t.session.save()).toBe(true);
  });

  test('«Guardar como» siempre pregunta y recuerda el archivo nuevo', async () => {
    const t = setup();
    await t.session.save();
    t.choose(songTarget('Otro.chipgrid'));
    await t.session.saveAs();
    expect(t.askSave).toHaveBeenCalledTimes(2);
    await t.session.save();
    expect(t.files.save.mock.calls[0]![2]).toBe('/docs/Otro.chipgrid');
  });

  test('si «Guardar como» se cancela, conserva el archivo anterior', async () => {
    const t = setup();
    await t.session.save();
    t.choose(null);
    await t.session.saveAs();
    await t.session.save();
    expect(t.files.save.mock.calls[0]![2]).toBe('/docs/Sin título.chipgrid');
  });
});

describe('cerrar', () => {
  test('sin cambios se cierra sin preguntar', async () => {
    const t = setup();
    expect(await t.session.requestClose()).toBe(true);
    expect(t.askUnsaved).not.toHaveBeenCalled();
  });

  test('Cancelar no cierra', async () => {
    const t = setup();
    t.edit();
    t.answer('cancel');
    expect(await t.session.requestClose()).toBe(false);
    expect(t.discardAutosave).not.toHaveBeenCalled();
  });

  test('«No guardar» cierra y borra el autoguardado', async () => {
    const t = setup();
    t.edit();
    t.answer('discard');
    expect(await t.session.requestClose()).toBe(true);
    expect(t.discardAutosave).toHaveBeenCalledTimes(1);
  });

  test('«Guardar» guarda y cierra; si falla, no cierra ni borra nada', async () => {
    const t = setup();
    t.edit();
    t.answer('save');
    expect(await t.session.requestClose()).toBe(true);
    t.edit();
    t.files.save.mockRejectedValue(new Error('x'));
    expect(await t.session.requestClose()).toBe(false);
    expect(t.discardAutosave).not.toHaveBeenCalled();
  });

  test('«Guardar» y cancelar la ventana no cierra', async () => {
    const t = setup();
    t.edit();
    t.answer('save');
    t.choose(null);
    expect(await t.session.requestClose()).toBe(false);
    expect(t.discardAutosave).not.toHaveBeenCalled();
  });

  test('con una pregunta ya abierta, otra petición de cierre no abre otra', async () => {
    const t = setup();
    t.edit();
    const answer = deferred<UnsavedChoice>();
    t.askUnsaved.mockReturnValueOnce(answer.promise);
    const first = t.session.requestClose();
    expect(await t.session.requestClose()).toBe(false);
    expect(t.askUnsaved).toHaveBeenCalledTimes(1);
    answer.resolve('cancel');
    expect(await first).toBe(false);
  });
});

describe('recuperar', () => {
  test('pone la canción rescatada, para el sonido y conserva si estaba sin guardar', () => {
    const t = setup();
    const song = other();
    t.session.restore(song, true);
    expect(t.state().song).toBe(song);
    expect(t.state().dirty).toBe(true);
    expect(t.stopPlayback).toHaveBeenCalled();
  });
});

describe('un guardado lento mientras se cambia de canción', () => {
  /** Empieza un guardado con la ventana que no termina hasta `slow.resolve`. */
  function slowSave() {
    const t = setup();
    t.edit();
    const slow = deferred<SaveTarget | null>();
    t.askSave.mockImplementationOnce(async (request) => {
      const target = await slow.promise;
      await request.perform(target!, () => {}, new AbortController().signal);
      return target;
    });
    const saving = t.session.save();
    return { t, slow, saving };
  }
  /** El archivo en que escribe el siguiente guardado; null si vuelve a abrir la ventana. */
  const nextSaveHandle = async (t: ReturnType<typeof setup>) => {
    t.files.save.mockClear();
    t.askSave.mockClear();
    t.choose(null);
    await t.session.save();
    return t.askSave.mock.calls.length > 0 ? null : t.files.save.mock.calls[0]![2];
  };

  test('Nueva: el guardado viejo no pone su archivo ni su línea base en la canción nueva', async () => {
    const { t, slow, saving } = slowSave();
    await vi.waitFor(() => expect(t.askSave).toHaveBeenCalled());
    t.answer('discard');
    await t.session.newSong();
    slow.resolve(songTarget('Vieja.chipgrid'));
    expect(await saving).toBe(false);
    expect(t.state().dirty).toBe(false);
    expect(await nextSaveHandle(t)).toBeNull();
  });

  test('Abrir: igual', async () => {
    const { t, slow, saving } = slowSave();
    await vi.waitFor(() => expect(t.askSave).toHaveBeenCalled());
    t.answer('discard');
    t.files.open.mockResolvedValue(file(serializeSong(other())));
    await t.session.open();
    slow.resolve(songTarget('Vieja.chipgrid'));
    await saving;
    expect(t.state().song.title).toBe('Otra');
    expect(t.state().dirty).toBe(false);
    expect(await nextSaveHandle(t)).toBe('h-otra.chipgrid');
  });

  test('un archivo de fuera: igual', async () => {
    const { t, slow, saving } = slowSave();
    await vi.waitFor(() => expect(t.askSave).toHaveBeenCalled());
    t.answer('discard');
    await t.session.openFile(file(serializeSong(other()), 'fuera.chipgrid'));
    slow.resolve(songTarget('Vieja.chipgrid'));
    await saving;
    expect(t.state().dirty).toBe(false);
    expect(await nextSaveHandle(t)).toBe('h-fuera.chipgrid');
  });

  test('un guardado que sigue en la cola no escribe la canción nueva', async () => {
    const { t, slow, saving } = slowSave();
    await vi.waitFor(() => expect(t.askSave).toHaveBeenCalled());
    const queued = t.session.save();
    t.answer('discard');
    await t.session.newSong();
    slow.resolve(songTarget('Vieja.chipgrid'));
    await Promise.all([saving, queued]);
    expect(t.askSave).toHaveBeenCalledTimes(1);
    expect(t.files.save).not.toHaveBeenCalled();
    expect(await queued).toBe(false);
  });

  test('un guardado del mismo patrón sigue funcionando si no se cambió de canción', async () => {
    const { t, slow, saving } = slowSave();
    slow.resolve(songTarget());
    expect(await saving).toBe(true);
    expect(t.state().dirty).toBe(false);
  });
});

describe('confirma lo que se está escribiendo antes de mirar si hay cambios', () => {
  const typing = (t: ReturnType<typeof setup>) => t.commitEdits.mockImplementation(() => t.edit());

  test('Nueva', async () => {
    const t = setup();
    typing(t);
    await t.session.newSong();
    expect(t.askUnsaved).toHaveBeenCalledTimes(1);
  });

  test('Abrir', async () => {
    const t = setup();
    typing(t);
    t.files.open.mockResolvedValue(file(serializeSong(other())));
    await t.session.open();
    expect(t.askUnsaved).toHaveBeenCalledTimes(1);
  });

  test('un archivo de fuera', async () => {
    const t = setup();
    typing(t);
    await t.session.openFile(file(serializeSong(other())));
    expect(t.askUnsaved).toHaveBeenCalledTimes(1);
  });

  test('cerrar', async () => {
    const t = setup();
    typing(t);
    expect(await t.session.requestClose()).toBe(false);
    expect(t.askUnsaved).toHaveBeenCalledTimes(1);
  });
});

describe('settled', () => {
  test('espera a los guardados en curso', async () => {
    const t = setup();
    const slow = deferred<SaveTarget | null>();
    t.askSave.mockReturnValueOnce(slow.promise);
    void t.session.save();
    let done = false;
    void t.session.settled().then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    slow.resolve(null);
    await vi.waitFor(() => expect(done).toBe(true));
  });
});

beforeEach(() => vi.clearAllMocks());
