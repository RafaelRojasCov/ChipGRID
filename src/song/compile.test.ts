import { describe, expect, test } from 'vitest';
import { bytesToBase64 } from './base64';
import { MAX_COMPILED_NOTES, compileArrangement, compilePattern } from './compile';
import { createInstrument, createNote, createPattern, createSong } from './factory';
import type { Song } from './types';
import { SAMPLES } from './samples';
import { TICKS_PER_BEAT, TICKS_PER_STEP, patternTicks } from './types';

const HEADER = 16;
const TRACK_WORDS = 4;
const INSTRUMENT_WORDS = 144;
const NOTE_WORDS = 6;

function parse(words: Int32Array) {
  const tracks = words[5]!;
  const instruments = words[6]!;
  const notes = words[7]!;
  const noteBase = HEADER + tracks * TRACK_WORDS + instruments * INSTRUMENT_WORDS;
  return {
    header: Array.from(words.slice(0, HEADER)),
    tracks: Array.from({ length: tracks }, (_, i) =>
      Array.from(words.slice(HEADER + i * TRACK_WORDS, HEADER + (i + 1) * TRACK_WORDS)),
    ),
    notes: Array.from({ length: notes }, (_, i) =>
      Array.from(words.slice(noteBase + i * NOTE_WORDS, noteBase + (i + 1) * NOTE_WORDS)),
    ),
    length: words.length,
    expectedLength: noteBase + notes * NOTE_WORDS,
  };
}

function setup() {
  const song = createSong();
  return { song, pattern: song.patterns[0]!, ids: song.tracks.map((t) => t.id) };
}

const compile = (song: Song, opts?: Parameters<typeof compilePattern>[2]) =>
  compilePattern(song, song.patterns[0]!.id, opts);

describe('compilePattern', () => {
  test('cabecera, pistas y largo del bloque', () => {
    const { song, pattern, ids } = setup();
    pattern.notes.push(createNote({ trackId: ids[0]!, start: 0, length: 96, pitch: 72 }));
    const out = parse(compile(song).words);
    expect(out.header.slice(0, 10)).toEqual([0x50554c38, 2, 12000, 0, 384, 5, 6, 1, 1, 2]);
    expect(out.tracks.map((t) => t[0])).toEqual([0, 0, 1, 2, 3]);
    // Versión 2: la segunda palabra de cada pista es su volumen en %.
    expect(out.tracks.map((t) => t[1])).toEqual([100, 100, 100, 100, 100]);
    // Tras las notas va el sample del bombo: su largo y sus bytes, de 4 en 4.
    expect(out.length).toBe(out.expectedLength + 1 + Math.ceil(SAMPLES.bombo!.length / 4));
    expect(patternTicks(pattern, 4)).toBe(4 * TICKS_PER_BEAT);
    expect(TICKS_PER_STEP * 4).toBe(TICKS_PER_BEAT);
  });

  test('el volumen de cada pista va en % al motor, también en las de batería', () => {
    const { song } = setup();
    song.tracks.forEach((track, i) => (track.volume = [100, 0, 37, 80, 5][i]!));
    expect(parse(compile(song).words).tracks.map((t) => t[1])).toEqual([100, 0, 37, 80, 5]);
  });

  test('opciones: tv y loop', () => {
    const { song } = setup();
    song.output = 'tv';
    expect(compile(song).words[9]).toBe(3);
    expect(compile(song, { loop: false }).words[9]).toBe(1);
  });

  test('el fin del loop sigue al compás y al número de compases', () => {
    const { song, pattern } = setup();
    song.beatsPerBar = 3;
    pattern.bars = 2;
    expect(compile(song).words[4]).toBe(2 * 3 * 96);
  });

  test('dos notas a la vez: suena la más aguda', () => {
    const { song, pattern, ids } = setup();
    pattern.notes.push(
      createNote({ trackId: ids[0]!, start: 0, length: 24, pitch: 60 }),
      createNote({ trackId: ids[0]!, start: 0, length: 24, pitch: 67 }),
      createNote({ trackId: ids[0]!, start: 0, length: 24, pitch: 64 }),
    );
    expect(parse(compile(song).words).notes.map((n) => n[3])).toEqual([67]);
  });

  test('dos golpes a la vez: suena el de más arriba en el kit', () => {
    const { song, pattern, ids } = setup();
    pattern.notes.push(
      createNote({ trackId: ids[3]!, start: 0, length: 24, pitch: 1 }),
      createNote({ trackId: ids[3]!, start: 0, length: 24, pitch: 0 }),
    );
    const notes = parse(compile(song).words).notes;
    expect(notes).toHaveLength(1);
    expect(notes[0]![3]).toBe(7); // fila 0 = Caja de ruido, índice 7
  });

  test('un golpe de una fila que no existe se descarta sin tapar a los demás', () => {
    const { song, pattern, ids } = setup();
    pattern.notes.push(
      createNote({ trackId: ids[4]!, start: 0, length: 24, pitch: 0 }),
      createNote({ trackId: ids[4]!, start: 0, length: 24, pitch: 5 }),
      createNote({ trackId: ids[4]!, start: 48, length: 24, pitch: 7 }),
    );
    const notes = parse(compile(song).words).notes;
    expect(notes.map((n) => [n[1], n[3]])).toEqual([[0, 15]]);
  });

  test('una nota nueva corta a la anterior', () => {
    const { song, pattern, ids } = setup();
    pattern.notes.push(
      createNote({ trackId: ids[0]!, start: 0, length: 96, pitch: 60 }),
      createNote({ trackId: ids[0]!, start: 48, length: 24, pitch: 62 }),
    );
    expect(parse(compile(song).words).notes.map((n) => [n[1], n[2]])).toEqual([
      [0, 48],
      [48, 24],
    ]);
  });

  test('una nota que cruza el final del patrón se recorta', () => {
    const { song, pattern, ids } = setup();
    pattern.notes.push(createNote({ trackId: ids[0]!, start: 360, length: 96, pitch: 60 }));
    expect(parse(compile(song).words).notes.map((n) => [n[1], n[2]])).toEqual([[360, 24]]);
  });

  test('al acortar el patrón, las notas de fuera no suenan pero siguen', () => {
    const { song, pattern, ids } = setup();
    pattern.bars = 2;
    pattern.notes.push(
      createNote({ trackId: ids[0]!, start: 0, length: 24, pitch: 60 }),
      createNote({ trackId: ids[0]!, start: 500, length: 24, pitch: 62 }),
    );
    expect(parse(compile(song).words).notes).toHaveLength(2);
    pattern.bars = 1;
    const out = compile(song);
    expect(parse(out.words).notes).toHaveLength(1);
    expect(out.noteCount).toBe(1);
    expect(pattern.notes).toHaveLength(2);
  });

  test('las notas salen ordenadas por inicio', () => {
    const { song, pattern, ids } = setup();
    pattern.notes.push(
      createNote({ trackId: ids[2]!, start: 96, length: 24, pitch: 40 }),
      createNote({ trackId: ids[0]!, start: 96, length: 24, pitch: 60 }),
      createNote({ trackId: ids[1]!, start: 24, length: 24, pitch: 60 }),
    );
    expect(parse(compile(song).words).notes.map((n) => [n[1], n[0]])).toEqual([
      [24, 1],
      [96, 0],
      [96, 2],
    ]);
  });

  test('solo silencia a las demás pistas; solo y silenciada queda en silencio', () => {
    const { song, pattern, ids } = setup();
    for (const id of ids.slice(0, 3)) {
      pattern.notes.push(createNote({ trackId: id, start: 0, length: 24, pitch: 60 }));
    }
    song.tracks[1]!.solo = true;
    let out = compile(song);
    expect(parse(out.words).tracks.map((t) => t[2])).toEqual([1, 0, 1, 1, 1]);
    expect(out.noteCount).toBe(1);
    song.tracks[1]!.muted = true;
    out = compile(song);
    expect(parse(out.words).tracks.map((t) => t[2])).toEqual([1, 1, 1, 1, 1]);
    expect(out.noteCount).toBe(0);
  });

  test('noteCount solo cuenta lo audible', () => {
    const { song, pattern, ids } = setup();
    pattern.notes.push(
      createNote({ trackId: ids[0]!, start: 0, length: 24, pitch: 60, velocity: 0 }),
      createNote({ trackId: ids[1]!, start: 0, length: 24, pitch: 60 }),
      createNote({ trackId: ids[2]!, start: 0, length: 24, pitch: 40 }),
    );
    song.tracks[1]!.volume = 0;
    song.tracks[2]!.muted = true;
    expect(compile(song).noteCount).toBe(0);
    song.tracks[1]!.volume = 1;
    expect(compile(song).noteCount).toBe(1);
  });

  test('overrides usa el instrumento del patrón', () => {
    const { song, pattern, ids } = setup();
    const own = createInstrument('Propio', 'pulse');
    own.volume.values = [7, 3];
    pattern.overrides[ids[0]!] = own;
    pattern.overrides[ids[3]!] = createInstrument('Ignorado', 'noise');
    pattern.notes.push(createNote({ trackId: ids[0]!, start: 0, length: 24, pitch: 60 }));
    const out = compile(song);
    const parsed = parse(out.words);
    // 2 pulsos + triángulo + 2 golpes de ruido + 1 de DPCM = 6, luego el override
    expect(parsed.header[6]).toBe(7);
    expect(parsed.notes[0]![5]).toBe(6);
    const base = HEADER + 5 * TRACK_WORDS + 6 * INSTRUMENT_WORDS;
    expect(Array.from(out.words.slice(base, base + 5))).toEqual([2, -1, -1, 7, 3]);
  });

  test('índices estables: pistas, overrides y al final la audición', () => {
    const { song, pattern, ids } = setup();
    expect(compile(song).auditionIndex).toBe(-1);
    pattern.overrides[ids[1]!] = createInstrument('Propio', 'pulse');
    const audition = createInstrument('Prueba', 'triangle');
    const out = compile(song, { audition });
    expect(out.auditionIndex).toBe(7);
    expect(out.words[6]).toBe(8);
  });

  test('los kits aportan cada golpe a la lista de instrumentos', () => {
    const { song, pattern, ids } = setup();
    pattern.notes.push(createNote({ trackId: ids[4]!, start: 0, length: 24, pitch: 0 }));
    const parsed = parse(compile(song).words);
    expect(parsed.notes[0]!.slice(3, 6)).toEqual([15, 15, 5]);
  });

  test('los samples se emiten tras las notas y cada instrumento apunta al suyo', () => {
    const { song, pattern, ids } = setup();
    song.tracks[4]!.kit!.push({
      id: 'h2',
      name: 'Tom',
      pitch: 15,
      instrument: createInstrument('Tom', 'dpcm', { sampleId: 'tom' }),
    });
    song.tracks[4]!.kit!.push({
      id: 'h3',
      name: 'Raro',
      pitch: 15,
      instrument: createInstrument('Raro', 'dpcm', { sampleId: 'no-existe' }),
    });
    pattern.notes.push(createNote({ trackId: ids[4]!, start: 0, length: 24, pitch: 0 }));
    const out = compile(song);
    const parsed = parse(out.words);
    expect(parsed.header[8]).toBe(2);
    const sampleOf = (i: number) => out.words[HEADER + 5 * TRACK_WORDS + i * INSTRUMENT_WORDS + 140]!;
    const kit = out.kitInstrument[4]!;
    expect(kit.map(sampleOf)).toEqual([0, 1, -1]);
    // Los instrumentos sin sample siguen en -1.
    expect(sampleOf(out.trackInstrument[0]!)).toBe(-1);
    // Bloque de samples: largo en bytes y bytes de 4 en 4 (primero el menos significativo).
    let at = parsed.expectedLength;
    for (const id of ['bombo', 'tom']) {
      const bytes = SAMPLES[id]!;
      expect(out.words[at]).toBe(bytes.length);
      const body = Array.from(out.words.slice(at + 1, at + 1 + Math.ceil(bytes.length / 4)));
      const unpacked = body.flatMap((w) => [w & 255, (w >> 8) & 255, (w >> 16) & 255, (w >>> 24) & 255]);
      expect(unpacked.slice(0, bytes.length)).toEqual(Array.from(bytes));
      at += 1 + body.length;
    }
    expect(out.words.length).toBe(at);
  });

  test('la audición también lleva su sample', () => {
    const { song } = setup();
    const audition = createInstrument('Caja', 'dpcm', { sampleId: 'caja' });
    const out = compile(song, { audition });
    expect(out.words[8]).toBe(2);
    const base = HEADER + 5 * TRACK_WORDS + out.auditionIndex * INSTRUMENT_WORDS;
    expect(out.words[base + 140]).toBe(1);
  });

  /** Los bytes del sample `n` del bloque de samples. */
  function sampleBytes(words: Int32Array, n: number): number[] {
    let at = parse(words).expectedLength;
    for (let i = 0; ; i++) {
      const length = words[at]!;
      const body = Array.from(words.slice(at + 1, at + 1 + Math.ceil(length / 4)));
      if (i === n) {
        return body.flatMap((w) => [w & 255, (w >> 8) & 255, (w >> 16) & 255, (w >>> 24) & 255]).slice(0, length);
      }
      at += 1 + body.length;
    }
  }

  test('los samples propios de la canción suenan, sin depender de lo instalado', () => {
    const { song, pattern, ids } = setup();
    const own = [1, 2, 3, 4, 5, 250];
    song.samples['pack:p/golpe#1'] = bytesToBase64(new Uint8Array(own));
    song.tracks[4]!.kit!.push({
      id: 'h2',
      name: 'Golpe',
      pitch: 15,
      instrument: createInstrument('Golpe', 'dpcm', { sampleId: 'pack:p/golpe#1' }),
    });
    pattern.notes.push(createNote({ trackId: ids[4]!, start: 0, length: 24, pitch: 1 }));
    const out = compile(song);
    expect(out.words[8]).toBe(2);
    const sampleOf = (i: number) => out.words[HEADER + 5 * TRACK_WORDS + i * INSTRUMENT_WORDS + 140]!;
    expect(out.kitInstrument[4]!.map(sampleOf)).toEqual([0, 1]);
    expect(sampleBytes(out.words, 0)).toEqual(Array.from(SAMPLES.bombo!));
    expect(sampleBytes(out.words, 1)).toEqual(own);
  });

  test('la audición de un sonido de paquete lleva el sample que trae', () => {
    const { song } = setup();
    const audition = createInstrument('Golpe', 'dpcm', { sampleId: 'pack:p/golpe#1' });
    const own = [9, 8, 7];
    const out = compile(song, { audition, auditionSamples: { 'pack:p/golpe#1': bytesToBase64(new Uint8Array(own)) } });
    expect(out.words[8]).toBe(2);
    const base = HEADER + 5 * TRACK_WORDS + out.auditionIndex * INSTRUMENT_WORDS;
    expect(out.words[base + 140]).toBe(1);
    expect(sampleBytes(out.words, 1)).toEqual(own);
    // Sin el sample, la audición queda sin sonido de sample, como un id desconocido.
    const without = compile(song, { audition });
    expect(without.words[HEADER + 5 * TRACK_WORDS + without.auditionIndex * INSTRUMENT_WORDS + 140]).toBe(-1);
  });

  test('una pista temporal para escuchar un tipo que la canción no tiene, sin tocar la canción', () => {
    const { song } = setup();
    expect(compile(song).auditionTrack).toBe(-1);
    const without = { ...song, tracks: song.tracks.filter((t) => t.kind !== 'dpcm') };
    const audition = createInstrument('Golpe', 'dpcm', { sampleId: 'bombo' });
    const out = compile(without, { audition, auditionKind: 'dpcm' });
    expect(out.auditionTrack).toBe(4);
    const parsed = parse(out.words);
    expect(parsed.tracks).toHaveLength(5);
    // Canal DPCM, al 100 % y sin callar.
    expect(parsed.tracks[4]).toEqual([3, 100, 0, 0]);
    expect(parsed.length).toBeGreaterThan(parsed.expectedLength);
    expect(without.tracks).toHaveLength(4);
  });

  test('sin sitio para la pista temporal no la añade', () => {
    const { song } = setup();
    const full = { ...song, tracks: Array.from({ length: 16 }, (_, i) => ({ ...song.tracks[0]!, id: `p${i}` })) };
    const out = compile(full, { audition: createInstrument('Golpe', 'noise'), auditionKind: 'noise' });
    expect(out.auditionTrack).toBe(-1);
    expect(out.words[5]).toBe(16);
  });

  test('patrón inexistente lanza un error claro', () => {
    expect(() => compilePattern(createSong(), 'nope')).toThrow(/nope/);
  });
});

describe('compileArrangement', () => {
  /** Pattern A (1 bar, one note) twice, then pattern B (2 bars, one note with its own lead). */
  function twoClips() {
    const { song, pattern: a, ids } = setup();
    a.notes.push(createNote({ trackId: ids[0]!, start: 24, length: 500, pitch: 60 }));
    const b = createPattern('B', 2);
    b.notes.push(createNote({ trackId: ids[0]!, start: 0, length: 48, pitch: 64 }));
    b.overrides[ids[0]!] = createInstrument('Own', 'pulse');
    song.patterns.push(b);
    song.arrangement = [
      { id: 'c1', patternId: a.id, repeat: 2 },
      { id: 'c2', patternId: b.id, repeat: 1 },
      { id: 'c3', patternId: a.id, repeat: 1 },
    ];
    return { song, a, b, ids };
  }

  test('clips and repeats in a row: offsets, clamped ends, header ticks and loop', () => {
    const { song } = twoClips();
    const out = compileArrangement(song);
    const parsed = parse(out.words);
    expect(parsed.header[3]).toBe(0);
    expect(parsed.header[4]).toBe(384 + 384 + 768 + 384);
    expect(parsed.header[9]! & 2).toBe(2);
    expect(compileArrangement(song, { loop: false }).words[9]! & 2).toBe(0);
    // [track, start, length, pitch]: the note of A is clamped to its own pattern's end.
    expect(parsed.notes.map((n) => n.slice(0, 4))).toEqual([
      [0, 24, 360, 60],
      [0, 408, 360, 60],
      [0, 768, 48, 64],
      [0, 1560, 360, 60],
    ]);
    expect(out.noteCount).toBe(4);
    expect(parsed.length).toBe(parsed.expectedLength + 1 + Math.ceil(SAMPLES.bombo!.length / 4));
  });

  test('one table: the override of a pattern is added once and only its notes use it', () => {
    const { song } = twoClips();
    const out = compileArrangement(song, { audition: createInstrument('Try', 'triangle') });
    const parsed = parse(out.words);
    // 6 track instruments, B's override (6), the audition (7).
    expect(parsed.header[6]).toBe(8);
    expect(parsed.notes.map((n) => n[5])).toEqual([0, 0, 6, 0]);
    expect(out.trackInstrument[0]).toBe(0);
    expect(out.auditionIndex).toBe(7);
  });

  test('missing patterns are skipped; empty or all missing throws', () => {
    const { song, a } = twoClips();
    song.arrangement.push({ id: 'x', patternId: 'gone', repeat: 3 });
    expect(compileArrangement(song).words[4]).toBe(1920);
    song.arrangement = [];
    expect(() => compileArrangement(song)).toThrow(/empty arrangement/);
    song.arrangement = [{ id: 'x', patternId: 'gone', repeat: 1 }];
    expect(() => compileArrangement(song)).toThrow(/empty arrangement/);
    song.arrangement = [{ id: 'y', patternId: a.id, repeat: 1 }];
    expect(compileArrangement(song).words[4]).toBe(384);
  });

  test('past the engine note cap: arrangement too large', () => {
    const { song, pattern, ids } = setup();
    for (let s = 0; s < 16; s++) pattern.notes.push(createNote({ trackId: ids[0]!, start: s * 24, length: 24, pitch: 60 }));
    const clips = Math.ceil(MAX_COMPILED_NOTES / 16 / 64);
    song.arrangement = Array.from({ length: clips }, (_, i) => ({ id: `c${i}`, patternId: pattern.id, repeat: 64 }));
    expect(compileArrangement(song).words[7]).toBe(MAX_COMPILED_NOTES);
    song.arrangement.push({ id: 'one-more', patternId: pattern.id, repeat: 1 });
    expect(() => compileArrangement(song)).toThrow(/arrangement too large/);
  });

  test('a single clip compiles to the same words as its pattern', () => {
    const { song, a, b } = twoClips();
    song.arrangement = [{ id: 'c', patternId: b.id, repeat: 1 }];
    expect(compileArrangement(song).words).toEqual(compilePattern(song, b.id).words);
    song.arrangement = [{ id: 'c', patternId: a.id, repeat: 1 }];
    expect(compileArrangement(song).words).toEqual(compilePattern(song, a.id).words);
  });
});
