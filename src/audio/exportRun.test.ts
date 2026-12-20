import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { compilePattern } from '../song/compile';
import { createNote, createSong } from '../song/factory';
import { type ExportMessage, type ExportRequest, applyMasterGain, runExport } from './exportRun';
import { renderLoop } from './renderLoop';
import { encodeWav } from './wav';
import { createEngine } from './wasm';

const wasm = readFileSync(new URL('../../public/chipgrid.wasm', import.meta.url));

function request(rate = 44100): ExportRequest {
  const song = createSong();
  song.bpm = 240;
  song.patterns[0]!.bars = 1;
  song.patterns[0]!.notes.push(createNote({ trackId: song.tracks[0]!.id, start: 0, length: 96, pitch: 72 }));
  const { words } = compilePattern(song, song.patterns[0]!.id, { loop: true });
  return { format: 'wav', wasm: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer, words, loopTicks: 384, bpm: 240, sampleRate: rate };
}

async function run(req = request()) {
  const posted: Array<{ message: ExportMessage; transfer?: Transferable[] }> = [];
  await runExport(req, (message, transfer) => posted.push({ message, transfer }));
  return posted;
}

describe('runExport (lo que hace el Web Worker)', () => {
  test('avisa del progreso y termina con el WAV, cuyo buffer se transfiere', async () => {
    const posted = await run();
    const kinds = posted.map((p) => p.message.type);
    expect(kinds.at(-1)).toBe('done');
    expect(kinds.slice(0, -1).every((k) => k === 'progress')).toBe(true);
    const done = posted.at(-1)!;
    const message = done.message as Extract<ExportMessage, { type: 'done' }>;
    expect(done.transfer).toEqual([message.bytes]);
    const header = new Uint8Array(message.bytes, 0, 4);
    expect(String.fromCharCode(...header)).toBe('RIFF');
  });

  test('es el mismo archivo que renderLoop + encodeWav', async () => {
    const req = request(48000);
    const message = (await run(req)).at(-1)!.message as Extract<ExportMessage, { type: 'done' }>;
    const expected = encodeWav({
      ...renderLoop(await createEngine(48000, wasm), req.words, req.loopTicks, req.bpm, 48000),
      sampleRate: 48000,
      loop: true,
    });
    expect(new Uint8Array(message.bytes)).toEqual(expected);
    // 384 ticks a 240 bpm: 1 s a 48 kHz, más 44 de cabecera y 68 de smpl.
    expect(message.bytes.byteLength).toBe(48000 * 4 + 44 + 68);
  });

  test('format mp3 entrega un MP3', async () => {
    const message = (await run({ ...request(), format: 'mp3' })).at(-1)!.message as Extract<ExportMessage, { type: 'done' }>;
    const bytes = new Uint8Array(message.bytes);
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]! & 0xe0).toBe(0xe0);
  });

  test('format ogg entrega un Ogg Vorbis', async () => {
    const message = (await run({ ...request(), format: 'ogg' })).at(-1)!.message as Extract<ExportMessage, { type: 'done' }>;
    expect(String.fromCharCode(...new Uint8Array(message.bytes, 0, 4))).toBe('OggS');
  });

  test('format wav sigue entregando el WAV de siempre', async () => {
    const message = (await run({ ...request(), format: 'wav' })).at(-1)!.message as Extract<ExportMessage, { type: 'done' }>;
    const bytes = new Uint8Array(message.bytes);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(new TextDecoder('latin1').decode(bytes)).toContain('smpl');
  });

  test('una canción que el motor rechaza llega como error, con el motivo', async () => {
    const req = { ...request(), words: new Int32Array([1, 2, 3]) };
    const posted = await run(req);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.message).toMatchObject({ type: 'error' });
    expect((posted[0]!.message as { message: string }).message).toContain('No se pudo reproducir la canción');
  });

  test('unos bytes que no son wasm llegan como error, no como excepción', async () => {
    const posted = await run({ ...request(), wasm: new Uint8Array([1, 2, 3]).buffer });
    expect(posted).toHaveLength(1);
    expect(posted[0]!.message.type).toBe('error');
  });
});

describe('master volume', () => {
  test('applyMasterGain scales both channels; 100 leaves them untouched', () => {
    const audio = { left: Float32Array.from([1, -0.5]), right: Float32Array.from([0.25, 0]) };
    expect(applyMasterGain(audio, 100).left).toEqual(Float32Array.from([1, -0.5]));
    applyMasterGain(audio, 50);
    expect(Array.from(audio.left)).toEqual([0.5, -0.25]);
    expect(Array.from(audio.right)).toEqual([0.125, 0]);
    applyMasterGain(audio, -3);
    expect(Array.from(audio.left)).toEqual([0, -0]);
  });

  test('runExport applies it before encoding: at 0 % the WAV is silent', async () => {
    const message = (await run({ ...request(), masterVolume: 0 })).at(-1)!.message as Extract<ExportMessage, { type: 'done' }>;
    const pcm = new Int16Array(message.bytes.slice(44, 44 + 4 * 1000));
    expect(pcm.every((v) => v === 0)).toBe(true);
  });
});
