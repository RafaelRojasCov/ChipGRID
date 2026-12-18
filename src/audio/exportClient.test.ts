import { describe, expect, test, vi } from 'vitest';
import { createNote, createPattern, createSong } from '../song/factory';
import { demoSong } from '../song/demo';
import { type ExportRequest, type WorkerLike, exportRequest, prepareExport, startExport } from './exportClient';
import type { ExportMessage } from './exportRun';

describe('prepareExport', () => {
  test('un patrón con notas: palabras de la canción con loop, largo y nombre del patrón', () => {
    const song = demoSong();
    const plan = prepareExport(song, song.patterns[0]!.id);
    if ('error' in plan) throw new Error('debía poder exportarse');
    expect(plan.loopTicks).toBe(4 * 4 * 96);
    expect(plan.bpm).toBe(140);
    expect(plan.patternName).toBe('Bosque');
    expect(plan.bars).toBe(4);
    expect(plan.words[9]! & 2).toBe(2); // loop encendido
    expect(plan.words[9]! & 1).toBe(0); // limpio
  });

  test('la salida Televisor y los silencios se aplican como al reproducir', () => {
    const song = demoSong();
    song.output = 'tv';
    song.tracks[0]!.muted = true;
    const plan = prepareExport(song, song.patterns[0]!.id);
    if ('error' in plan) throw new Error('debía poder exportarse');
    expect(plan.words[9]! & 1).toBe(1);
    const header = 16;
    expect(plan.words[header + 2]).toBe(1); // la pista 0 va silenciada
  });

  test('sin notas: error «nothing-to-export»', () => {
    const song = createSong();
    expect(prepareExport(song, song.patterns[0]!.id)).toEqual({ error: 'nothing-to-export' });
  });

  test('con todas las pistas silenciadas: error «nothing-to-export»', () => {
    const song = demoSong();
    song.tracks.forEach((t) => (t.muted = true));
    expect(prepareExport(song, song.patterns[0]!.id)).toEqual({ error: 'nothing-to-export' });
  });

  test('con todas las pistas a 0 % de volumen: error «nothing-to-export»', () => {
    const song = demoSong();
    song.tracks.forEach((t) => (t.volume = 0));
    expect(prepareExport(song, song.patterns[0]!.id)).toEqual({ error: 'nothing-to-export' });
    song.tracks[2]!.volume = 1;
    expect(prepareExport(song, song.patterns[0]!.id)).not.toHaveProperty('error');
  });

  test('con solo en una pista vacía: error «nothing-to-export»', () => {
    const song = createSong();
    song.patterns[0]!.notes.push(createNote({ trackId: song.tracks[0]!.id, start: 0, length: 24, pitch: 60 }));
    song.tracks[1]!.solo = true;
    expect(prepareExport(song, song.patterns[0]!.id)).toEqual({ error: 'nothing-to-export' });
  });

  test('las notas de otro patrón no cuentan', () => {
    const song = demoSong();
    song.patterns[0]!.notes = [];
    expect(prepareExport(song, song.patterns[0]!.id)).toEqual({ error: 'nothing-to-export' });
  });
});

describe('prepareExport, scope song', () => {
  function arranged() {
    const song = demoSong();
    const extra = createPattern('Extra', 2);
    song.patterns.push(extra);
    song.arrangement = [
      { id: 'a', patternId: song.patterns[0]!.id, repeat: 2 },
      { id: 'b', patternId: extra.id, repeat: 1 },
    ];
    song.masterVolume = 70;
    return song;
  }

  test('the whole arrangement: song ticks, bars, title, scope and master volume reach the request', () => {
    const song = arranged();
    const plan = prepareExport(song, song.patterns[0]!.id, 'song');
    if ('error' in plan) throw new Error('debía poder exportarse');
    expect(plan.loopTicks).toBe(2 * 4 * 4 * 96 + 2 * 4 * 96);
    expect(plan.bars).toBe(10);
    expect(plan.patternName).toBe(song.title);
    expect(plan.words[9]! & 2).toBe(2);
    const request = exportRequest(plan, { format: 'wav', wasm: new ArrayBuffer(4), sampleRate: 44100 });
    expect(request).toMatchObject({ scope: 'song', masterVolume: 70, loopTicks: plan.loopTicks, bpm: 140 });
  });

  test('empty arrangement, only missing patterns or nothing audible: nothing-to-export', () => {
    const song = arranged();
    song.arrangement = [];
    expect(prepareExport(song, song.patterns[0]!.id, 'song')).toEqual({ error: 'nothing-to-export' });
    song.arrangement = [{ id: 'x', patternId: 'gone', repeat: 1 }];
    expect(prepareExport(song, song.patterns[0]!.id, 'song')).toEqual({ error: 'nothing-to-export' });
    song.arrangement = [{ id: 'b', patternId: song.patterns[1]!.id, repeat: 4 }];
    expect(prepareExport(song, song.patterns[0]!.id, 'song')).toEqual({ error: 'nothing-to-export' });
  });
});

class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: ExportMessage }) => void) | null = null;
  onerror: ((event: { message?: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  posted: Array<{ message: unknown; transfer?: Transferable[] }> = [];
  terminated = false;
  postMessage(message: unknown, transfer?: Transferable[]) {
    this.posted.push({ message, transfer });
  }
  terminate() {
    this.terminated = true;
  }
  emit(message: ExportMessage) {
    this.onmessage?.({ data: message });
  }
}

const REQUEST: ExportRequest = {
  format: 'wav',
  wasm: new ArrayBuffer(4),
  words: new Int32Array([1]),
  loopTicks: 384,
  bpm: 120,
  sampleRate: 44100,
};

function start() {
  const worker = new FakeWorker();
  const onProgress = vi.fn();
  const job = startExport(REQUEST, onProgress, () => worker);
  return { worker, onProgress, job };
}

describe('startExport', () => {
  test('envía la petición al worker', () => {
    const { worker } = start();
    expect(worker.posted).toHaveLength(1);
    expect(worker.posted[0]!.message).toEqual(REQUEST);
  });

  test('repite el progreso y entrega los bytes del WAV al terminar; el worker se libera', async () => {
    const { worker, onProgress, job } = start();
    worker.emit({ type: 'progress', fraction: 0.5 });
    const wav = new Uint8Array([1, 2, 3]).buffer;
    worker.emit({ type: 'done', bytes: wav });
    expect(onProgress).toHaveBeenCalledWith(0.5);
    expect(await job.result).toEqual(new Uint8Array([1, 2, 3]));
    expect(worker.terminated).toBe(true);
  });

  test('un error del worker rechaza con su motivo y lo libera', async () => {
    const { worker, job } = start();
    worker.emit({ type: 'error', message: 'No se pudo reproducir la canción (firma incorrecta)' });
    await expect(job.result).rejects.toThrow('firma incorrecta');
    expect(worker.terminated).toBe(true);
  });

  test('si el worker no arranca (onerror) rechaza con un motivo en español', async () => {
    const { worker, job } = start();
    worker.onerror?.({ message: 'Script error' });
    await expect(job.result).rejects.toThrow('segundo plano');
    expect(worker.terminated).toBe(true);
  });

  test('cancelar termina el worker y después no llega nada más', async () => {
    const { worker, onProgress, job } = start();
    job.cancel();
    expect(worker.terminated).toBe(true);
    worker.emit({ type: 'progress', fraction: 0.9 });
    worker.emit({ type: 'done', bytes: new ArrayBuffer(8) });
    expect(onProgress).not.toHaveBeenCalled();
    await expect(job.result).rejects.toMatchObject({ name: 'AbortError' });
  });

  test('cancelar dos veces, o después de terminar, no hace nada', async () => {
    const { worker, job } = start();
    worker.emit({ type: 'done', bytes: new ArrayBuffer(8) });
    await job.result;
    job.cancel();
    job.cancel();
    expect(worker.terminated).toBe(true);
  });
});
