import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { createNote, createSong } from './factory';
import { bytesToBase64 } from './base64';
import { MAX_SONG_SAMPLES, parseSong, serializeSong } from './file';
import type { Song } from './types';

const PACK_SAMPLE = bytesToBase64(new Uint8Array([0x55, 0xaa, 0x0f]));

function sample(): Song {
  const song = createSong();
  const [a, , , noise] = song.tracks;
  song.patterns[0]!.notes.push(
    createNote({ trackId: a!.id, start: 0, length: 24, pitch: 72 }),
    createNote({ trackId: noise!.id, start: 24, length: 24, pitch: 1 }),
  );
  song.patterns[0]!.overrides[a!.id] = { ...a!.instrument!, id: 'own', name: 'Propio' };
  return song;
}

/** Texto de una canción válida estropeada a mano: `change` puede escribir valores imposibles con `as never`. */
function broken(change: (song: Song) => void): string {
  const song = sample();
  change(song);
  return serializeSong(song);
}

const DAMAGED = { ok: false, reason: 'damaged' } as const;

describe('parseSong', () => {
  test('serializar y leer devuelve la misma canción', () => {
    const song = sample();
    expect(parseSong(serializeSong(song))).toEqual({ ok: true, song });
  });

  test('a file written as Pulso8 (format "pulso8") still opens', () => {
    const song = sample();
    const old = JSON.stringify({ ...JSON.parse(serializeSong(song)), format: 'pulso8' });
    expect(parseSong(old)).toEqual({ ok: true, song });
  });

  test('JSON roto → damaged; version 5 → newer', () => {
    expect(parseSong('{"format":')).toEqual(DAMAGED);
    expect(parseSong('')).toEqual(DAMAGED);
    expect(parseSong(broken((s) => (s.version = 5 as never)))).toEqual({ ok: false, reason: 'newer' });
    expect(parseSong(broken((s) => (s.version = 7.5 as never)))).toEqual({ ok: false, reason: 'newer' });
    expect(parseSong(broken((s) => (s.version = '2' as never)))).toEqual(DAMAGED);
    expect(parseSong(broken((s) => (s.version = 1.5 as never)))).toEqual(DAMAGED);
    expect(parseSong(broken((s) => (s.version = 0 as never)))).toEqual(DAMAGED);
    expect(parseSong(broken((s) => (s.format = 'otro' as never)))).toEqual(DAMAGED);
  });

  test('nunca lanza, sea cual sea el texto', () => {
    const texts = ['null', '1', '[]', '"x"', '{}', 'true', '{"format":"chipgrid"}', '{"format":"chipgrid","version":1,"tracks":5}'];
    for (const text of texts) expect(parseSong(text)).toEqual(DAMAGED);
  });

  const cases: [string, (s: Song) => void][] = [
    ['nota con pitch 200', (s) => (s.patterns[0]!.notes[0]!.pitch = 200)],
    ['nota con inicio negativo', (s) => (s.patterns[0]!.notes[0]!.start = -1)],
    ['nota con inicio fraccionario', (s) => (s.patterns[0]!.notes[0]!.start = 1.5)],
    ['nota de duración 0', (s) => (s.patterns[0]!.notes[0]!.length = 0)],
    ['nota con fuerza 16', (s) => (s.patterns[0]!.notes[0]!.velocity = 16)],
    ['nota de una pista que no existe', (s) => (s.patterns[0]!.notes[0]!.trackId = 'zzz')],
    ['ids de nota repetidos', (s) => (s.patterns[0]!.notes[1]!.id = s.patterns[0]!.notes[0]!.id)],
    ['bpm 59', (s) => (s.bpm = 59)],
    ['bpm 241', (s) => (s.bpm = 241)],
    ['compás 5', (s) => (s.beatsPerBar = 5 as never)],
    ['sin patrones', (s) => (s.patterns = [])],
    ['129 patrones', (s) => (s.patterns = Array.from({ length: 129 }, (_, i) => ({ ...s.patterns[0]!, id: `p${i}` })))],
    ['patrón con 0 compases', (s) => (s.patterns[0]!.bars = 0)],
    ['patrón con 17 compases', (s) => (s.patterns[0]!.bars = 17)],
    ['patrón con 1.5 compases', (s) => (s.patterns[0]!.bars = 1.5)],
    ['ids de patrón repetidos', (s) => void s.patterns.push({ ...s.patterns[0]! })],
    ['8193 notas', (s) => (s.patterns[0]!.notes = Array.from({ length: 8193 }, (_, i) => ({ ...s.patterns[0]!.notes[0]!, id: `n${i}` })))],
    ['cuatro pistas', (s) => void s.tracks.pop()],
    ['pistas en otro orden', (s) => void s.tracks.reverse()],
    ['ids de pista repetidos', (s) => (s.tracks[1]!.id = s.tracks[0]!.id)],
    ['pulso sin instrumento', (s) => (s.tracks[0]!.instrument = null)],
    ['pulso con kit', (s) => (s.tracks[0]!.kit = s.tracks[3]!.kit)],
    ['ruido con instrumento', (s) => (s.tracks[3]!.instrument = s.tracks[0]!.instrument)],
    ['ruido sin kit', (s) => (s.tracks[3]!.kit = null)],
    ['kit vacío', (s) => (s.tracks[3]!.kit = [])],
    ['kit de 9 golpes', (s) => (s.tracks[3]!.kit = Array.from({ length: 9 }, (_, i) => ({ ...s.tracks[3]!.kit![0]!, id: `h${i}` })))],
    ['golpe con altura 16', (s) => (s.tracks[3]!.kit![0]!.pitch = 16)],
    ['instrumento de otro tipo', (s) => (s.tracks[0]!.instrument!.kind = 'triangle')],
    ['volumen de pista 101 %', (s) => (s.tracks[0]!.volume = 101)],
    ['volumen de pista negativo', (s) => (s.tracks[0]!.volume = -1)],
    ['volumen de pista fraccionario', (s) => (s.tracks[0]!.volume = 50.5)],
    ['secuencia de 33 valores', (s) => (s.tracks[0]!.instrument!.volume.values = new Array<number>(33).fill(1))],
    ['secuencia con valor fraccionario', (s) => (s.tracks[0]!.instrument!.volume.values = [1.5])],
    ['loop fuera de la secuencia', (s) => (s.tracks[0]!.instrument!.volume.loop = s.tracks[0]!.instrument!.volume.values.length)],
    ['release -2', (s) => (s.tracks[0]!.instrument!.volume.release = -2)],
    ['override de una pista que no existe', (s) => (s.patterns[0]!.overrides.zzz = s.tracks[0]!.instrument!)],
    ['override de otro tipo', (s) => (s.patterns[0]!.overrides[s.tracks[0]!.id]!.kind = 'noise')],
    ['escala desconocida', (s) => (s.scale.kind = 'lidia' as never)],
    ['salida desconocida', (s) => (s.output = 'hifi' as never)],
    ['clip de un patrón que no existe', (s) => void s.arrangement.push({ id: 'c', patternId: 'zzz', repeat: 1 })],
    ['clip con repetición 0', (s) => void s.arrangement.push({ id: 'c', patternId: s.patterns[0]!.id, repeat: 0 })],
    ['clip con repetición 65', (s) => void s.arrangement.push({ id: 'c', patternId: s.patterns[0]!.id, repeat: 65 })],
    ['clip con repetición fraccionaria', (s) => void s.arrangement.push({ id: 'c', patternId: s.patterns[0]!.id, repeat: 1.5 })],
    ['ids de clip repetidos', (s) => void s.arrangement.push(...[0, 1].map(() => ({ id: 'c', patternId: s.patterns[0]!.id, repeat: 1 })))],
    ['257 clips', (s) => (s.arrangement = Array.from({ length: 257 }, (_, i) => ({ id: `c${i}`, patternId: s.patterns[0]!.id, repeat: 1 })))],
    ['volumen general 101 %', (s) => (s.masterVolume = 101)],
    ['volumen general fraccionario', (s) => (s.masterVolume = 50.5)],
  ];
  test.each(cases)('%s → damaged', (_name, change) => {
    expect(parseSong(broken(change))).toEqual(DAMAGED);
  });

  test('desde la versión 2 se guarda el volumen de cada pista en %', () => {
    const song = sample();
    song.tracks.forEach((track, i) => (track.volume = [100, 0, 37, 80, 5][i]!));
    const text = serializeSong(song);
    expect(JSON.parse(text)).toMatchObject({ version: 4 });
    expect(parseSong(text)).toEqual({ ok: true, song });
  });

  describe('archivos de la versión 1 (volumen de pista de 0 a 15)', () => {
    const base = sample();
    /** Texto de `base` como en la versión 1, con estos volúmenes. */
    function v1(volumes: unknown[]): string {
      const raw = JSON.parse(serializeSong(base)) as { version: number; tracks: { volume: unknown }[] };
      raw.version = 1;
      raw.tracks.forEach((track, i) => (track.volume = volumes[i]));
      return JSON.stringify(raw);
    }

    test('se abren con el volumen al 100 %, que suena igual que antes', () => {
      const result = parseSong(v1([15, 15, 15, 15, 15]));
      expect(result.ok && result.song.version).toBe(4);
      expect(result.ok && result.song.tracks.map((t) => t.volume)).toEqual([100, 100, 100, 100, 100]);
      // Lo demás no cambia.
      expect(result).toEqual({ ok: true, song: base });
    });

    test('otros volúmenes se pasan a su proporción en %', () => {
      const result = parseSong(v1([0, 3, 9, 14, 15]));
      expect(result.ok && result.song.tracks.map((t) => t.volume)).toEqual([0, 20, 60, 93, 100]);
    });

    test('un volumen fuera de 0..15 sigue siendo un archivo dañado', () => {
      expect(parseSong(v1([16, 15, 15, 15, 15]))).toEqual(DAMAGED);
      expect(parseSong(v1([100, 15, 15, 15, 15]))).toEqual(DAMAGED);
      expect(parseSong(v1([1.5, 15, 15, 15, 15]))).toEqual(DAMAGED);
    });
  });

  test('los campos extra se ignoran y no se conservan', () => {
    const song = sample();
    const text = serializeSong(song).replace('"title"', '"extra":1,"title"').replace('"bars"', '"extra":2,"bars"');
    expect(text.match(/"extra"/g)).toHaveLength(2);
    const result = parseSong(text);
    expect(result).toEqual({ ok: true, song });
    expect(result.ok && serializeSong(result.song)).not.toContain('extra');
  });

  const rawCases: [string, (raw: Record<string, unknown>) => void][] = [
    ['versión 3 sin samples', (raw) => delete raw.samples],
    ['versión 4 sin línea de tiempo', (raw) => delete raw.arrangement],
    ['versión 4 sin volumen general', (raw) => delete raw.masterVolume],
    ['samples que no son un objeto', (raw) => (raw.samples = [])],
    ['sample que no es texto', (raw) => (raw.samples = { x: 3 })],
    ['sample que no es base64', (raw) => (raw.samples = { x: 'no es base64!' })],
    ['sample vacío', (raw) => (raw.samples = { x: '' })],
    ['sample de 4082 bytes', (raw) => (raw.samples = { x: bytesToBase64(new Uint8Array(4082)) })],
    ['sample con id vacío', (raw) => (raw.samples = { '': PACK_SAMPLE })],
  ];
  test.each(rawCases)('%s → damaged', (_name, change) => {
    const raw = JSON.parse(serializeSong(sample())) as Record<string, unknown>;
    change(raw);
    expect(parseSong(JSON.stringify(raw))).toEqual(DAMAGED);
  });

  test.each([1, 2])('una canción de la versión %i se abre como versión 4, sin samples propios', (version) => {
    const song = sample();
    const old = JSON.parse(serializeSong(song)) as { version: number; samples?: unknown; tracks: { volume: number }[] };
    old.version = version;
    // En la versión 1 el volumen iba de 0 a 15: 15 es el 100 % de ahora.
    if (version === 1) old.tracks.forEach((track) => (track.volume = 15));
    delete old.samples;
    expect(parseSong(JSON.stringify(old))).toEqual({ ok: true, song });
    // Aunque traiga «samples», antes de la versión 3 no existían: se ignoran.
    old.samples = { x: PACK_SAMPLE };
    expect(parseSong(JSON.stringify(old))).toEqual({ ok: true, song });
  });

  test('la versión 4 guarda la línea de tiempo y el volumen general', () => {
    const song = sample();
    const id = song.patterns[0]!.id;
    song.arrangement = [
      { id: 'c1', patternId: id, repeat: 1 },
      { id: 'c2', patternId: id, repeat: 64 },
    ];
    song.masterVolume = 0;
    const text = serializeSong(song);
    expect(JSON.parse(text)).toMatchObject({ version: 4, masterVolume: 0, arrangement: song.arrangement });
    expect(parseSong(text)).toEqual({ ok: true, song });
  });

  test('una canción de la versión 3 se abre sin línea de tiempo y con el volumen general al 100 %', () => {
    const song = sample();
    const old = JSON.parse(serializeSong(song)) as Record<string, unknown>;
    old.version = 3;
    // Lo que traiga de más se ignora: en la versión 3 no existía.
    old.arrangement = 'basura';
    old.masterVolume = 999;
    expect(parseSong(JSON.stringify(old))).toEqual({ ok: true, song });
    expect(song.arrangement).toEqual([]);
    expect(song.masterVolume).toBe(100);
  });

  test('guarda los samples que usa la canción, y solo esos', () => {
    const song = sample();
    const dpcm = song.tracks[4]!.kit![0]!;
    dpcm.instrument.sampleId = 'pack:p/golpe#1';
    song.samples = { 'pack:p/golpe#1': PACK_SAMPLE, 'pack:p/viejo#2': PACK_SAMPLE };
    const text = serializeSong(song);
    expect(JSON.parse(text).version).toBe(4);
    expect(JSON.parse(text).samples).toEqual({ 'pack:p/golpe#1': PACK_SAMPLE });
    const parsed = parseSong(text);
    expect(parsed.ok && parsed.song.samples).toEqual({ 'pack:p/golpe#1': PACK_SAMPLE });
    // Un sample del límite justo, y uno usado por un instrumento propio de un patrón.
    song.samples['pack:p/golpe#1'] = bytesToBase64(new Uint8Array(4081));
    expect(parseSong(serializeSong(song)).ok).toBe(true);
  });

  test('admite un número limitado de samples', () => {
    const song = sample();
    const many = Object.fromEntries(Array.from({ length: MAX_SONG_SAMPLES + 1 }, (_, i) => [`s${i}`, PACK_SAMPLE]));
    const raw = JSON.parse(serializeSong(song)) as Record<string, unknown>;
    raw.samples = many;
    expect(parseSong(JSON.stringify(raw))).toEqual(DAMAGED);
    raw.samples = Object.fromEntries(Object.entries(many).slice(1));
    expect(parseSong(JSON.stringify(raw)).ok).toBe(true);
  });

  test('un id "__proto__" en overrides no contamina nada', () => {
    const song = sample();
    const text = serializeSong(song).replace('"overrides":{', '"overrides":{"__proto__":{},');
    expect(parseSong(text)).toEqual(DAMAGED);
    expect(({} as Record<string, unknown>).kind).toBeUndefined();
  });
});

describe('canción de ejemplo', () => {
  test('examples/Aventura.chipgrid se abre y tiene notas en las cinco pistas', () => {
    const text = readFileSync(new URL('../../examples/Aventura.chipgrid', import.meta.url), 'utf8');
    const result = parseSong(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { song } = result;
    expect(song.title).toBe('Aventura');
    const pattern = song.patterns[0]!;
    for (const track of song.tracks) expect(pattern.notes.some((n) => n.trackId === track.id)).toBe(true);
  });
});
