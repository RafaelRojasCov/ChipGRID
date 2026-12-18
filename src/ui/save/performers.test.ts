import { beforeEach, describe, expect, type Mock, test, vi } from 'vitest';
import { strings } from '../../i18n';
import type { FilePort } from '../../platform/files';
import type { ExportPlan } from '../../audio/exportClient';
import type { SaveTarget } from './saveTypes';

/** Un trabajo de exportación a mano: se le da progreso, se termina o se cancela desde la prueba. */
const job = vi.hoisted(() => ({
  request: null as unknown,
  onProgress: null as null | ((fraction: number) => void),
  resolve: null as null | ((bytes: Uint8Array) => void),
  reject: null as null | ((error: Error) => void),
  cancel: null as null | Mock<() => void>,
}));
vi.mock('../../audio/exportClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../audio/exportClient')>()),
  loadWasmBytes: async () => new ArrayBuffer(8),
  startExport: (request: unknown, onProgress: (fraction: number) => void) => {
    job.request = request;
    job.onProgress = onProgress;
    const result = new Promise<Uint8Array>((resolve, reject) => {
      job.resolve = resolve;
      job.reject = reject;
    });
    result.catch(() => {});
    job.cancel = vi.fn(() => job.reject!(new DOMException('exportación cancelada', 'AbortError')));
    return { result, cancel: job.cancel };
  },
}));

const { audioPerformer, songPerformer } = await import('./performers');

const plan: ExportPlan = { words: new Int32Array([1, 2]), loopTicks: 768, bpm: 120, bars: 2, patternName: 'Patrón 1' };
const target = (format: SaveTarget['format']): SaveTarget => ({
  format,
  fileName: `Aventura.${format}`,
  path: `/música/Aventura.${format}`,
  sampleRate: 48000,
});

function fakeFiles() {
  return {
    open: vi.fn<FilePort['open']>(),
    save: vi.fn<FilePort['save']>(),
    openBinary: vi.fn<FilePort['openBinary']>(),
    writeTarget: vi.fn<FilePort['writeTarget']>(async (to) => to.path),
  } satisfies FilePort;
}

beforeEach(() => {
  job.request = job.onProgress = job.resolve = job.reject = null;
});

const started = () => vi.waitFor(() => expect(job.resolve).not.toBeNull());

describe('audio', () => {
  test('calcula con el formato y la frecuencia elegidos y escribe los bytes', async () => {
    const files = fakeFiles();
    const bytes = new Uint8Array([0xff, 0xfb]);
    const done = audioPerformer(plan, files)(target('mp3'), () => {}, new AbortController().signal);
    await started();
    expect(job.request).toMatchObject({ format: 'mp3', sampleRate: 48000, loopTicks: 768, bpm: 120, words: plan.words });
    job.resolve!(bytes);
    await done;
    expect(files.writeTarget).toHaveBeenCalledWith(target('mp3'), bytes, 'audio/mpeg');
  });

  test('arma la petición con el alcance y el volumen maestro del plan', async () => {
    const songPlan: ExportPlan = { ...plan, scope: 'song', masterVolume: 60 };
    const asked: string[] = [];
    const done = audioPerformer((scope) => (asked.push(scope), songPlan), fakeFiles())(
      { ...target('ogg'), scope: 'song' },
      () => {},
      new AbortController().signal,
    );
    await started();
    expect(asked).toEqual(['song']);
    expect(job.request).toMatchObject({ format: 'ogg', scope: 'song', masterVolume: 60 });
    job.resolve!(new Uint8Array(4));
    await done;
  });

  test('too-large rechaza con su propio texto', async () => {
    await expect(
      audioPerformer(() => ({ error: 'too-large' }), fakeFiles())(target('wav'), () => {}, new AbortController().signal),
    ).rejects.toThrow(strings.export.tooLarge);
  });

  test('el progreso llega a onProgress', async () => {
    const onProgress = vi.fn();
    const done = audioPerformer(plan, fakeFiles())(target('wav'), onProgress, new AbortController().signal);
    await started();
    job.onProgress!(0.25);
    job.onProgress!(0.5);
    job.resolve!(new Uint8Array(4));
    await done;
    expect(onProgress.mock.calls).toEqual([[0.25], [0.5]]);
  });

  test('abortar la señal cancela el trabajo y no escribe', async () => {
    const files = fakeFiles();
    const control = new AbortController();
    const done = audioPerformer(plan, files)(target('wav'), () => {}, control.signal);
    await started();
    control.abort();
    expect(job.cancel).toHaveBeenCalled();
    await done;
    expect(files.writeTarget).not.toHaveBeenCalled();
  });

  test('si se aborta justo al terminar el cálculo, tampoco escribe', async () => {
    const files = fakeFiles();
    const control = new AbortController();
    const done = audioPerformer(plan, files)(target('wav'), () => {}, control.signal);
    await started();
    job.resolve!(new Uint8Array(4));
    control.abort();
    await done;
    expect(files.writeTarget).not.toHaveBeenCalled();
  });

  test('con la señal ya abortada no empieza nada', async () => {
    const files = fakeFiles();
    const control = new AbortController();
    control.abort();
    await audioPerformer(plan, files)(target('wav'), () => {}, control.signal);
    expect(job.request).toBeNull();
    expect(files.writeTarget).not.toHaveBeenCalled();
  });

  test('un fallo del cálculo rechaza con la frase entera en español', async () => {
    const done = audioPerformer(plan, fakeFiles())(target('wav'), () => {}, new AbortController().signal);
    await started();
    job.reject!(new Error('sin memoria'));
    await expect(done).rejects.toThrow(strings.export.failed('sin memoria'));
  });

  test('un fallo al escribir llega tal cual (la ventana lo explica)', async () => {
    const files = fakeFiles();
    const failure = new Error('el disco está lleno');
    files.writeTarget.mockRejectedValue(failure);
    const done = audioPerformer(plan, files)(target('wav'), () => {}, new AbortController().signal);
    await started();
    job.resolve!(new Uint8Array(4));
    await expect(done).rejects.toBe(failure);
  });
});

describe('reintentar tras un fallo al escribir', () => {
  test('no vuelve a calcular: escribe lo calculado, aunque sea en otra ruta', async () => {
    const files = fakeFiles();
    files.writeTarget.mockRejectedValueOnce(new Error('el disco está lleno'));
    const perform = audioPerformer(plan, files);
    const bytes = new Uint8Array([1, 2, 3]);
    const first = perform(target('wav'), () => {}, new AbortController().signal);
    await started();
    job.resolve!(bytes);
    await expect(first).rejects.toThrow('el disco está lleno');
    job.request = null;
    const other = { ...target('wav'), path: '/otra/Aventura.wav' };
    await perform(other, () => {}, new AbortController().signal);
    expect(job.request).toBeNull();
    expect(files.writeTarget).toHaveBeenLastCalledWith(other, bytes, 'audio/wav');
  });

  test('con otro formato o frecuencia sí calcula de nuevo', async () => {
    const files = fakeFiles();
    files.writeTarget.mockRejectedValueOnce(new Error('sin permiso'));
    const perform = audioPerformer(plan, files);
    const first = perform(target('wav'), () => {}, new AbortController().signal);
    await started();
    job.resolve!(new Uint8Array(4));
    await expect(first).rejects.toThrow();
    job.request = job.resolve = null;
    const again = perform({ ...target('wav'), sampleRate: 44100 }, () => {}, new AbortController().signal);
    await started();
    expect(job.request).toMatchObject({ format: 'wav', sampleRate: 44100 });
    job.resolve!(new Uint8Array(4));
    await again;
  });
});

describe('canción', () => {
  test('escribe el texto y pasa el handle', async () => {
    const files = fakeFiles();
    const onWritten = vi.fn();
    await songPerformer('{"canción":"ñ"}', files, onWritten)(target('song'), () => {}, new AbortController().signal);
    const [to, bytes, mime] = files.writeTarget.mock.calls[0]!;
    expect(to).toEqual(target('song'));
    expect(new TextDecoder().decode(bytes)).toBe('{"canción":"ñ"}');
    expect(mime).toBe('application/json');
    expect(onWritten).toHaveBeenCalledWith('/música/Aventura.song');
  });

  test('con la señal abortada no escribe', async () => {
    const files = fakeFiles();
    const onWritten = vi.fn();
    const control = new AbortController();
    control.abort();
    await songPerformer('{}', files, onWritten)(target('song'), () => {}, control.signal);
    expect(files.writeTarget).not.toHaveBeenCalled();
    expect(onWritten).not.toHaveBeenCalled();
  });
});
