import type { DrumHit, Instrument, Macro, Note, Pattern, Song, TrackKind } from './types';
import { base64ToBytes } from './base64';
import { SAMPLES } from './samples';
import { isDrumKind, patternTicks } from './types';

const MAGIC = 0x50554c38;
/** 2: la segunda palabra de cada pista es su volumen en % (`VERSION` en song.rs). */
const VERSION = 2;
const HEADER_WORDS = 16;
const SEQUENCE_STEPS = 32;
/** Pistas que acepta el motor (`MAX_TRACKS` en song.rs). */
const MAX_TRACKS = 16;
const KIND_CODE: Record<TrackKind, number> = { pulse: 0, triangle: 1, noise: 2, dpcm: 3 };

export interface Compiled {
  words: Int32Array;
  auditionIndex: number;
  /** Índice de la pista temporal para escuchar (`auditionKind`), o -1 si no la hay. */
  auditionTrack: number;
  /** Índice del instrumento que usa cada pista; -1 en las de batería. */
  trackInstrument: number[];
  /** Por pista, el índice del instrumento de cada golpe de su kit. */
  kitInstrument: number[][];
  noteCount: number;
}

interface CompiledNote {
  track: number;
  start: number;
  length: number;
  pitch: number;
  velocity: number;
  instrument: number;
}

function macroWords(macro: Macro): number[] {
  const values = macro.values.slice(0, SEQUENCE_STEPS);
  const padded = values.concat(new Array<number>(SEQUENCE_STEPS - values.length).fill(0));
  return [values.length, macro.loop, macro.release, ...padded];
}

function instrumentWords(instrument: Instrument, sample: number): number[] {
  return [
    ...macroWords(instrument.volume),
    ...macroWords(instrument.arpeggio),
    ...macroWords(instrument.pitch),
    ...macroWords(instrument.timbre),
    sample,
    0,
    0,
    0,
  ];
}

/** Bytes de un sample: su largo y luego 4 por palabra, el primero en la parte baja. */
function sampleWords(bytes: Uint8Array): number[] {
  const words: number[] = [bytes.length];
  for (let i = 0; i < bytes.length; i += 4) {
    words.push(
      (bytes[i]! | ((bytes[i + 1] ?? 0) << 8) | ((bytes[i + 2] ?? 0) << 16) | ((bytes[i + 3] ?? 0) << 24)) | 0,
    );
  }
  return words;
}

/** De varias notas con el mismo inicio, la que suena: la más aguda; en batería, la fila más alta del kit (la menor). */
export function resolveSimultaneous(notes: Note[], drum: boolean): Note[] {
  const winners = new Map<number, Note>();
  for (const note of notes) {
    const current = winners.get(note.start);
    if (!current || (drum ? note.pitch < current.pitch : note.pitch > current.pitch)) {
      winners.set(note.start, note);
    }
  }
  return [...winners.values()].sort((a, b) => a.start - b.start);
}

/** Bytes ya leídos de los samples en base64: la canción se compila con cada cambio. */
const decoded = new Map<string, Uint8Array | null>();

function decode(data: string): Uint8Array | null {
  let bytes = decoded.get(data);
  if (bytes === undefined) {
    if (decoded.size >= 64) decoded.clear();
    bytes = base64ToBytes(data);
    decoded.set(data, bytes && bytes.length > 0 ? bytes : null);
  }
  return bytes ?? null;
}

export interface CompileOptions {
  /** Sonido que se escucha suelto (biblioteca o teclado); va el último. */
  audition?: Instrument;
  /** Samples que trae ese sonido (uno de un paquete aún no puesto en la canción), en base64 por id. */
  auditionSamples?: Record<string, string>;
  /**
   * Canal de una pista temporal, sin notas, que se añade al final solo para escuchar un sonido de
   * un tipo que la canción no tiene. No toca la canción. Sin sitio (16 pistas), no se añade.
   */
  auditionKind?: TrackKind;
  loop?: boolean;
}

interface BaseInstruments {
  instruments: Instrument[];
  trackInstrument: number[];
  kitInstrument: number[][];
}

/** The tracks' instruments (each kit in order): the start of every instrument table. */
function baseInstruments(song: Song): BaseInstruments {
  const instruments: Instrument[] = [];
  const trackInstrument: number[] = song.tracks.map(() => -1);
  const kitInstrument: number[][] = song.tracks.map(() => []);
  song.tracks.forEach((track, t) => {
    if (track.kit) {
      for (const hit of track.kit) {
        kitInstrument[t]!.push(instruments.length);
        instruments.push(hit.instrument);
      }
    } else if (track.instrument) {
      trackInstrument[t] = instruments.length;
      instruments.push(track.instrument);
    }
  });
  return { instruments, trackInstrument, kitInstrument };
}

/** Appends the pattern's overrides to `instruments`; returns the instrument index of each track inside that pattern. */
function withOverrides(song: Song, pattern: Pattern, base: BaseInstruments, instruments: Instrument[]): number[] {
  const trackInstrument = [...base.trackInstrument];
  song.tracks.forEach((track, t) => {
    const override = pattern.overrides[track.id];
    if (override && !isDrumKind(track.kind) && trackInstrument[t]! >= 0) {
      trackInstrument[t] = instruments.length;
      instruments.push(override);
    }
  });
  return trackInstrument;
}

/** The notes of one pass of the pattern, from tick 0, unsorted; `noteCount` counts the audible ones. */
function patternNotes(
  song: Song,
  pattern: Pattern,
  trackInstrument: number[],
  kitInstrument: number[][],
): { notes: CompiledNote[]; noteCount: number } {
  const ticks = patternTicks(pattern, song.beatsPerBar);
  const anySolo = song.tracks.some((t) => t.solo);
  const notes: CompiledNote[] = [];
  let noteCount = 0;
  song.tracks.forEach((track, t) => {
    const drum = isDrumKind(track.kind);
    const silent = track.muted || (anySolo && !track.solo);
    const kit: DrumHit[] = track.kit ?? [];
    const inside = pattern.notes.filter(
      (n) =>
        n.trackId === track.id &&
        n.start >= 0 &&
        n.start < ticks &&
        (!drum || kit[n.pitch] !== undefined),
    );
    const resolved = resolveSimultaneous(inside, drum);
    resolved.forEach((note, i) => {
      const end = Math.min(resolved[i + 1]?.start ?? ticks, ticks, note.start + note.length);
      const length = end - note.start;
      if (length < 1) return;
      notes.push({
        track: t,
        start: note.start,
        length,
        pitch: drum ? kit[note.pitch]!.pitch : note.pitch,
        velocity: note.velocity,
        instrument: drum ? kitInstrument[t]![note.pitch]! : trackInstrument[t]!,
      });
      if (!silent && track.volume > 0 && note.velocity > 0) noteCount++;
    });
  });
  return { notes, noteCount };
}

/** Appends the audition instrument, if any; returns its index or -1. */
function addAudition(instruments: Instrument[], opts: CompileOptions): number {
  if (!opts.audition) return -1;
  instruments.push(opts.audition);
  return instruments.length - 1;
}

/** Words of the compiled song: header, tracks, instruments, notes (already sorted) and the samples they use. */
function assemble(
  song: Song,
  instruments: Instrument[],
  auditionIndex: number,
  notes: CompiledNote[],
  loopTicks: number,
  opts: CompileOptions,
): { words: Int32Array; auditionTrack: number } {
  const anySolo = song.tracks.some((t) => t.solo);
  // Solo viajan los samples que algún instrumento usa; un id desconocido queda sin sample (-1).
  // Primero los propios de la canción (de paquetes), luego los de ChipGRID y por último los que trae
  // el sonido que se escucha.
  const own = song.samples ?? {};
  const bytesOf = (id: string, audition: boolean): Uint8Array | null => {
    if (Object.hasOwn(own, id)) return decode(own[id]!);
    if (Object.hasOwn(SAMPLES, id)) return SAMPLES[id]!;
    if (audition && opts.auditionSamples && Object.hasOwn(opts.auditionSamples, id)) {
      return decode(opts.auditionSamples[id]!);
    }
    return null;
  };
  const sampleIds: string[] = [];
  const sampleData: Uint8Array[] = [];
  const sampleIndex = (instrument: Instrument, audition = false): number => {
    const id = instrument.sampleId;
    if (id === undefined) return -1;
    const known = sampleIds.indexOf(id);
    if (known >= 0) return known;
    const bytes = bytesOf(id, audition);
    if (bytes === null) return -1;
    sampleIds.push(id);
    sampleData.push(bytes);
    return sampleIds.length - 1;
  };
  const instrumentBlock = instruments.flatMap((instrument, i) =>
    instrumentWords(instrument, sampleIndex(instrument, i === auditionIndex)),
  );

  const words: number[] = new Array<number>(HEADER_WORDS).fill(0);
  words[0] = MAGIC;
  words[1] = VERSION;
  words[2] = Math.round(song.bpm * 100);
  words[3] = 0;
  const auditionTrack = opts.auditionKind !== undefined && song.tracks.length < MAX_TRACKS ? song.tracks.length : -1;
  words[4] = loopTicks;
  words[5] = song.tracks.length + (auditionTrack >= 0 ? 1 : 0);
  words[6] = instruments.length;
  words[7] = notes.length;
  words[8] = sampleIds.length;
  words[9] = (song.output === 'tv' ? 1 : 0) | ((opts.loop ?? true) ? 2 : 0);
  for (const track of song.tracks) {
    const silent = track.muted || (anySolo && !track.solo);
    words.push(KIND_CODE[track.kind], track.volume, silent ? 1 : 0, 0);
  }
  // La pista temporal suena al 100 % y nunca está callada.
  if (auditionTrack >= 0) words.push(KIND_CODE[opts.auditionKind!], 100, 0, 0);
  for (const word of instrumentBlock) words.push(word);
  // A loop, not a spread: a whole song has far more words than a call can take as arguments.
  for (const n of notes) {
    words.push(n.track, n.start, n.length, n.pitch, n.velocity, n.instrument);
  }
  for (const bytes of sampleData) for (const word of sampleWords(bytes)) words.push(word);
  return { words: Int32Array.from(words), auditionTrack };
}

const byStartThenTrack = (a: CompiledNote, b: CompiledNote) => a.start - b.start || a.track - b.track;

export function compilePattern(song: Song, patternId: string, opts: CompileOptions = {}): Compiled {
  const pattern = song.patterns.find((p) => p.id === patternId);
  if (!pattern) throw new Error(`Patrón inexistente: ${patternId}`);

  // Instrumentos: los de las pistas (cada kit en orden), luego los del patrón, al final la audición.
  const base = baseInstruments(song);
  const instruments = [...base.instruments];
  const trackInstrument = withOverrides(song, pattern, base, instruments);
  const auditionIndex = addAudition(instruments, opts);

  const { notes, noteCount } = patternNotes(song, pattern, trackInstrument, base.kitInstrument);
  notes.sort(byStartThenTrack);
  const ticks = patternTicks(pattern, song.beatsPerBar);
  const { words, auditionTrack } = assemble(song, instruments, auditionIndex, notes, ticks, opts);
  return { words, auditionIndex, auditionTrack, trackInstrument, kitInstrument: base.kitInstrument, noteCount };
}

/** Notes the engine accepts in one compiled song (`MAX_NOTES` in song.rs). */
export const MAX_COMPILED_NOTES = 65_536;
/** Instruments the engine accepts in one compiled song (`MAX_INSTRUMENTS` in song.rs). */
export const MAX_COMPILED_INSTRUMENTS = 256;

/**
 * The whole arrangement as one linear note stream, same word format as `compilePattern`, looping
 * from tick 0 to the end of the last clip. Clips of missing patterns are skipped. Instruments: the
 * tracks' table, then one entry per (pattern, track) override in use, then the audition.
 * `trackInstrument` is the tracks' own (no override). Throws if nothing is left to play, or with
 * `arrangement too large` past the engine's capacity.
 */
export function compileArrangement(song: Song, opts: CompileOptions = {}): Compiled {
  const base = baseInstruments(song);
  const instruments = [...base.instruments];
  const passes = new Map<string, { notes: CompiledNote[]; noteCount: number; ticks: number }>();
  const plan: { pass: { notes: CompiledNote[]; noteCount: number; ticks: number }; repeat: number }[] = [];
  let total = 0;
  for (const clip of song.arrangement) {
    const pattern = song.patterns.find((p) => p.id === clip.patternId);
    if (!pattern) continue;
    let pass = passes.get(pattern.id);
    if (!pass) {
      const trackInstrument = withOverrides(song, pattern, base, instruments);
      pass = {
        ...patternNotes(song, pattern, trackInstrument, base.kitInstrument),
        ticks: patternTicks(pattern, song.beatsPerBar),
      };
      passes.set(pattern.id, pass);
    }
    const repeat = Math.max(1, Math.floor(clip.repeat) || 1);
    plan.push({ pass, repeat });
    total += pass.notes.length * repeat;
  }
  if (plan.length === 0) throw new Error('empty arrangement');
  const auditionIndex = addAudition(instruments, opts);
  if (total > MAX_COMPILED_NOTES || instruments.length > MAX_COMPILED_INSTRUMENTS) {
    throw new Error('arrangement too large');
  }

  const notes: CompiledNote[] = [];
  let noteCount = 0;
  let offset = 0;
  for (const { pass, repeat } of plan) {
    for (let r = 0; r < repeat; r++) {
      for (const note of pass.notes) notes.push({ ...note, start: note.start + offset });
      noteCount += pass.noteCount;
      offset += pass.ticks;
    }
  }
  notes.sort(byStartThenTrack);
  const { words, auditionTrack } = assemble(song, instruments, auditionIndex, notes, offset, opts);
  return {
    words,
    auditionIndex,
    auditionTrack,
    trackInstrument: base.trackInstrument,
    kitInstrument: base.kitInstrument,
    noteCount,
  };
}
