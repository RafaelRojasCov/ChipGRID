import { createNote } from './factory';
import {
  buildChord,
  type DrumRole,
  harmonicIntervals,
  hashSeed,
  kitRoles,
  mod12,
  mulberry32,
  pick,
  type Rng,
  snapToScale,
} from './generateTheory';
import { pitchRange } from './notes';
import type { Note, Pattern, ScaleKind, Song, Track } from './types';
import { TICKS_PER_STEP } from './types';

export const MOODS = ['adventure', 'calm', 'tense', 'boss'] as const;
export type Mood = (typeof MOODS)[number];

export interface GenerateOptions {
  /** The same seed, mood and song settings always give the same notes. */
  seed: number;
  mood: Mood;
  /** Ids of the tracks to leave untouched; every other track is rewritten. */
  locked?: ReadonlySet<string>;
}

/** Tempo and scale that suit a mood. The UI may offer to apply them; `generatePattern` never does. */
export interface SuggestedSettings {
  bpm: number;
  scale: { root: number; kind: ScaleKind };
}

/** A note in 16th steps; `pitch` is a MIDI note or, on drum tracks, a kit row. */
interface Ev {
  step: number;
  len: number;
  pitch: number;
  vel: number;
}

interface Ctx {
  mood: Mood;
  seed: number;
  /** The song's scale is chromatic: `scale` is then a parent mode and semitone neighbours are allowed. */
  chromatic: boolean;
  root: number;
  scale: readonly number[];
  beats: number;
  stepsPerBar: number;
  bars: number;
  total: number;
  /** Chord tones per bar, as intervals from the scale root (root, third, fifth). */
  chords: number[][];
}

const STEPS_PER_BEAT = 4;

/** Chord roots per 4 bars, as semitones from the tonic; snapped to the song's scale. */
const PROGRESSIONS: Record<Mood, { bright: number[][]; dark: number[][] }> = {
  adventure: {
    bright: [[0, 7, 9, 5], [0, 5, 7, 0], [0, 9, 5, 7], [0, 5, 9, 7]],
    dark: [[0, 8, 10, 0], [0, 10, 8, 7], [0, 5, 8, 10], [0, 3, 10, 8]],
  },
  calm: {
    bright: [[0, 5, 0, 7], [0, 9, 5, 0], [0, 5, 9, 5], [0, 2, 5, 0]],
    dark: [[0, 5, 0, 8], [0, 8, 3, 10], [0, 3, 5, 0]],
  },
  tense: {
    bright: [[9, 5, 9, 4], [9, 2, 4, 9], [9, 9, 5, 4]],
    dark: [[0, 1, 0, 8], [0, 8, 7, 0], [0, 0, 1, 0], [0, 3, 1, 0]],
  },
  boss: {
    bright: [[9, 5, 7, 4], [9, 9, 5, 7], [9, 7, 5, 4]],
    dark: [[0, 0, 8, 10], [0, 10, 8, 7], [0, 1, 0, 7], [0, 8, 0, 10]],
  },
};

/** Melody rhythm cells in steps (negative = rest); each spans whole beats. */
const CELLS: Record<Mood, number[][]> = {
  adventure: [[4], [2, 2], [3, 1], [2, 1, 1], [1, 1, 2], [8], [3, 3, 2], [6, 2], [-2, 2]],
  calm: [[8], [4], [12], [-4], [2, 2], [6, 2], [4, -4]],
  tense: [[-1, 3], [3, 1], [-2, 2], [1, 1, -2], [3, 3, 2], [4], [1, -1, 2]],
  boss: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [2, 2], [3, 1], [-1, 1, 1, 1], [2, -1, 1]],
};

/** Melody movement along the scale, in scale degrees. */
const MOVES: Record<Mood, number[]> = {
  adventure: [-2, -1, -1, 1, 1, 1, 2, 3, -3, 0],
  calm: [-1, -1, 1, 1, 0, 2, -2],
  tense: [-1, -1, 1, 1, 0, 0, 2, -2],
  boss: [-1, 1, 0, 0, 2, -2, 4, -4, 3],
};

/** Bass per bar in 8ths: R root, 5 fifth, 8 octave, - tie, . rest (3/4 uses the first six). */
const BASS: Record<Mood, string[]> = {
  adventure: ['R-8R5-8R', 'R-R85-8-', 'R.R8R585'],
  calm: ['R---5---', 'R-----5-', 'R---8-5-'],
  tense: ['R..R.RR.', 'R.R..R.5', 'R..R..R8'],
  boss: ['RR8RRR85', 'R8R8R858', 'RRRR8855'],
};

const ARPEGGIOS = [
  [0, 1, 2, 1],
  [0, 2, 1, 2],
  [2, 1, 0, 1],
];

const isPhraseEnd = (ctx: Ctx, bar: number) => ctx.bars > 1 && (bar % 4 === 3 || bar === ctx.bars - 1);

/**
 * Rewrites the notes of the unlocked tracks of `pattern` (a draft: it is mutated in place), using the
 * song's own scale, tempo, time signature and track kinds. Rule-based, never random notes.
 */
export function generatePattern(song: Song, pattern: Pattern, options: GenerateOptions): void {
  const { mood, seed } = options;
  const locked = options.locked ?? new Set<string>();
  const ctx = context(song, pattern, mood, seed);

  const pulses = song.tracks.filter((t) => t.kind === 'pulse' && t.basePitch >= 48);
  const basses = song.tracks.filter((t) => t.kind === 'triangle' || (t.kind === 'pulse' && t.basePitch < 48));
  const noises = song.tracks.filter((t) => t.kind === 'noise' && t.kit && t.kit.length > 0);
  const samples = song.tracks.filter((t) => t.kind === 'dpcm' && t.kit && t.kit.length > 0);

  const out = new Map<string, Ev[]>();
  const [melody, ...harmonies] = pulses;
  let lead: Ev[] = [];
  if (melody) {
    lead = locked.has(melody.id)
      ? pattern.notes
          .filter((n) => n.trackId === melody.id)
          .map((n) => ({
            step: Math.floor(n.start / TICKS_PER_STEP),
            len: Math.max(1, Math.ceil(n.length / TICKS_PER_STEP)),
            pitch: n.pitch,
            vel: n.velocity,
          }))
      : melodyPart(ctx, melody);
    out.set(melody.id, lead);
  }
  harmonies.forEach((t, i) => out.set(t.id, harmonyPart(ctx, t, lead, i > 0)));
  for (const t of basses) out.set(t.id, bassPart(ctx, t));
  noises.forEach((t, i) => {
    for (const [id, evs] of drumParts(ctx, t, i === 0 ? samples[0] : undefined)) out.set(id, evs);
  });
  samples.forEach((t, i) => {
    if (i > 0 || noises.length === 0) for (const [id, evs] of drumParts(ctx, undefined, t)) out.set(id, evs);
  });

  const rewritten = new Set(song.tracks.filter((t) => !locked.has(t.id)).map((t) => t.id));
  const fresh: Note[] = [];
  for (const t of song.tracks) {
    if (!rewritten.has(t.id)) continue;
    for (const e of tidy(out.get(t.id) ?? [], ctx.total)) {
      fresh.push(
        createNote({
          trackId: t.id,
          start: e.step * TICKS_PER_STEP,
          length: e.len * TICKS_PER_STEP,
          pitch: e.pitch,
          velocity: Math.min(15, Math.max(1, Math.round(e.vel))),
        }),
      );
    }
  }
  pattern.notes = [...pattern.notes.filter((n) => !rewritten.has(n.trackId)), ...fresh];
}

function context(song: Song, pattern: Pattern, mood: Mood, seed: number): Ctx {
  const kind = song.scale.kind;
  const native = harmonicIntervals(kind, false);
  const dark = kind === 'chromatic' ? mood === 'tense' || mood === 'boss' : !native.includes(4);
  const scale = harmonicIntervals(kind, dark);
  const rng = mulberry32(hashSeed(seed, mood, 'form'));
  const set = PROGRESSIONS[mood];
  const progression = pick(rng, dark ? set.dark : set.bright).map((i) => buildChord(snapToScale(i, scale), scale));
  const beats = song.beatsPerBar;
  const bars = Math.max(1, pattern.bars);
  const chords = Array.from({ length: bars }, (_, bar) => progression[bar % progression.length]!);
  // Close an 8+ bar pattern on the tonic so the loop lands home.
  if (bars >= 8) chords[bars - 1] = progression[0]!;
  const stepsPerBar = beats * STEPS_PER_BEAT;
  return { mood, seed, chromatic: kind === 'chromatic', root: mod12(song.scale.root), scale, beats, stepsPerBar, bars, total: bars * stepsPerBar, chords };
}

/** One note at a time, inside the pattern, sorted. */
function tidy(evs: Ev[], total: number): Ev[] {
  const sorted = [...evs].filter((e) => e.step >= 0 && e.step < total).sort((a, b) => a.step - b.step);
  const result: Ev[] = [];
  sorted.forEach((e, i) => {
    if (result.at(-1)?.step === e.step) return;
    const next = sorted.slice(i + 1).find((n) => n.step > e.step)?.step ?? total;
    const len = Math.min(e.len, next - e.step, total - e.step);
    if (len > 0) result.push({ ...e, len });
  });
  return result;
}

function trackRange(track: Track, below: number, above: number): { lo: number; hi: number } {
  const r = pitchRange(track);
  let lo = Math.max(r.min, track.basePitch - below);
  let hi = Math.min(r.max, track.basePitch + above);
  if (hi - lo < 12) {
    hi = Math.min(r.max, Math.max(hi, lo + 12));
    lo = Math.max(r.min, hi - 12);
  }
  return { lo, hi };
}

/** Every scale pitch between lo and hi. */
function ladderOf(ctx: Ctx, lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let p = lo; p <= hi; p++) if (ctx.scale.includes(mod12(p - ctx.root))) out.push(p);
  return out;
}

/** The index nearest `from` whose pitch class (from the root) is in `pcs`. */
function nearestWith(ctx: Ctx, ladder: number[], from: number, pcs: readonly number[]): number {
  for (let d = 0; d < ladder.length; d++) {
    for (const i of [from - d, from + d]) {
      if (i >= 0 && i < ladder.length && pcs.includes(mod12(ladder[i]! - ctx.root))) return i;
    }
  }
  return Math.min(Math.max(from, 0), ladder.length - 1);
}

const nearestPitchIndex = (ladder: number[], pitch: number) =>
  ladder.reduce((best, p, i) => (Math.abs(p - pitch) < Math.abs(ladder[best]! - pitch) ? i : best), 0);

interface MotifNote {
  step: number;
  len: number;
  off: number;
}

function rhythmBar(rng: Rng, mood: Mood, beats: number): { step: number; len: number }[] {
  const notes: { step: number; len: number }[] = [];
  let beat = 0;
  while (beat < beats) {
    const fits = CELLS[mood].filter((c) => c.reduce((s, d) => s + Math.abs(d), 0) / STEPS_PER_BEAT <= beats - beat);
    let cell = pick(rng, fits);
    if (beat === 0 && mood !== 'tense' && cell[0]! < 0) cell = pick(rng, fits);
    let step = beat * STEPS_PER_BEAT;
    for (const d of cell) {
      if (d > 0) notes.push({ step, len: d });
      step += Math.abs(d);
    }
    beat = step / STEPS_PER_BEAT;
  }
  if (notes.length === 0) notes.push({ step: 0, len: STEPS_PER_BEAT });
  return notes;
}

function melodyPart(ctx: Ctx, track: Track): Ev[] {
  const rng = mulberry32(hashSeed(ctx.seed, ctx.mood, 'melody'));
  const { lo, hi } = trackRange(track, 5, 14);
  const ladder = ladderOf(ctx, lo, hi);
  const anchor = nearestPitchIndex(ladder, track.basePitch);
  const motifBars = ctx.bars >= 4 && rng() < (ctx.mood === 'boss' ? 0.4 : 0.6) ? 2 : 1;

  let off = pick(rng, [0, 2, 4]);
  const motif: MotifNote[][] = Array.from({ length: motifBars }, () =>
    rhythmBar(rng, ctx.mood, ctx.beats).map((r) => {
      off += pick(rng, MOVES[ctx.mood]);
      if (off > 7) off = 14 - off;
      if (off < -3) off = -6 - off;
      return { ...r, off };
    }),
  );

  const half = Math.floor(ctx.beats / 2) * STEPS_PER_BEAT;
  const loud = ctx.mood === 'calm' ? [12, 10] : [15, 13];
  const evs: Ev[] = [];
  for (let bar = 0; bar < ctx.bars; bar++) {
    const chord = ctx.chords[bar]!;
    let notes = motif[bar % motifBars]!.map((n) => ({ ...n }));
    if (bar >= motifBars) {
      if (rng() < 0.35) notes = tweakRhythm(rng, notes);
      if (bar % 4 === 2 && rng() < 0.4) notes = notes.map((n) => ({ ...n, off: -n.off }));
    }
    // Follow on from the previous bar instead of leaping, but drift back toward the track's register.
    const prev = evs.at(-1);
    const from = prev && notes[0] ? ladder.indexOf(prev.pitch) - notes[0].off : anchor;
    const base = nearestWith(ctx, ladder, Math.round((2 * from + anchor) / 3), [chord[0]!]);
    const clampIdx = (i: number) => Math.min(Math.max(i, 0), ladder.length - 1);
    let barEvs = notes.map((n) => {
      let idx = clampIdx(base + n.off);
      if (n.step % STEPS_PER_BEAT === 0) idx = nearestWith(ctx, ladder, idx, chord);
      return { step: n.step, len: n.len, idx };
    });
    // Move the bar an octave when that avoids a leap of more than a fifth from the previous note.
    const first = barEvs[0];
    if (prev && first) {
      const octave = ctx.scale.length;
      const leap = ladder[first.idx]! - prev.pitch;
      const shift = leap > 7 ? -octave : leap < -7 ? octave : 0;
      if (shift && barEvs.every((e) => e.idx + shift >= 0 && e.idx + shift < ladder.length)) {
        for (const e of barEvs) e.idx += shift;
      }
    }
    if (isPhraseEnd(ctx, bar)) {
      barEvs = barEvs.filter((e) => e.step < half);
      const cadence = bar === ctx.bars - 1 || bar % 8 === 7;
      const target = cadence ? chord[0]! : (chord[1] ?? chord[0]!);
      const from = barEvs.at(-1)?.idx ?? base;
      barEvs.push({ step: half, len: ctx.stepsPerBar - half - 2, idx: nearestWith(ctx, ladder, from, [target]) });
    } else if (ctx.bars === 1 && barEvs.length > 0) {
      const last = barEvs.at(-1)!;
      last.idx = nearestWith(ctx, ladder, last.idx, [chord[0]!]);
    }
    for (const e of barEvs) {
      evs.push({
        step: bar * ctx.stepsPerBar + e.step,
        len: e.len,
        pitch: ladder[e.idx]!,
        vel: e.step % STEPS_PER_BEAT === 0 ? loud[0]! : loud[1]!,
      });
    }
  }

  // A chromatic scale lets tense and boss tunes lean into the next note from a semitone below.
  if (ctx.chromatic && (ctx.mood === 'tense' || ctx.mood === 'boss')) {
    evs.forEach((e, i) => {
      const next = evs[i + 1];
      if (next && e.len === 1 && e.step % STEPS_PER_BEAT !== 0 && next.pitch - 1 >= lo && rng() < 0.25) {
        e.pitch = next.pitch - 1;
      }
    });
  }
  return evs;
}

function tweakRhythm(rng: Rng, notes: MotifNote[]): MotifNote[] {
  const longest = notes.reduce<MotifNote | undefined>((a, n) => (n.len >= 2 && (!a || n.len > a.len) ? n : a), undefined);
  if (longest && rng() < 0.6) {
    const first = Math.floor(longest.len / 2);
    return notes.flatMap((n) =>
      n === longest ? [{ ...n, len: first }, { step: n.step + first, len: n.len - first, off: n.off + pick(rng, [-1, 1]) }] : [n],
    );
  }
  if (notes.length >= 2) {
    const [a, b] = notes.slice(-2) as [MotifNote, MotifNote];
    return [...notes.slice(0, -2), { ...a, len: b.step + b.len - a.step }];
  }
  return notes;
}

function chordTones(ctx: Ctx, chord: number[], lo: number, hi: number): number[] {
  const tones: number[] = [];
  for (let p = lo; p <= hi; p++) if (chord.includes(mod12(p - ctx.root))) tones.push(p);
  return tones;
}

function harmonyPart(ctx: Ctx, track: Track, lead: Ev[], pad: boolean): Ev[] {
  const rng = mulberry32(hashSeed(ctx.seed, ctx.mood, 'harmony', pad ? 'pad' : 'main'));
  const { lo, hi } = trackRange(track, 7, 7);
  const style = pad ? 'sustain' : ctx.mood === 'calm' ? pick(rng, ['sustain', 'slowArp']) : ctx.mood;
  const order = pick(rng, ARPEGGIOS);
  const leadAt = (step: number) => lead.find((e) => e.step <= step && step < e.step + e.len)?.pitch;
  const evs: Ev[] = [];
  for (let bar = 0; bar < ctx.bars; bar++) {
    const tones = chordTones(ctx, ctx.chords[bar]!, lo, hi);
    const start = Math.max(0, Math.min(nearestPitchIndex(tones, track.basePitch - 3), tones.length - 3));
    const voice = (i: number) => tones[Math.min(start + i, tones.length - 1)]!;
    const at = bar * ctx.stepsPerBar;
    const add = (step: number, len: number, pitch: number, vel: number) => evs.push({ step: at + step, len, pitch, vel });
    if (style === 'adventure' || style === 'boss' || style === 'slowArp') {
      const len = style === 'boss' ? 1 : style === 'adventure' ? 2 : 4;
      for (let s = 0, i = 0; s < ctx.stepsPerBar; s += len, i++) add(s, len, voice(order[i % 4]!), style === 'boss' ? 7 : 8);
    } else if (style === 'tense') {
      for (let b = 0; b < ctx.beats; b++) add(b * STEPS_PER_BEAT + 2, 2, voice(1 + (b % 2)), 9);
    } else {
      const span = ctx.beats === 4 ? 8 : 12;
      for (let s = 0; s < ctx.stepsPerBar; s += span) {
        const melodyPitch = leadAt(at + s);
        const below = melodyPitch === undefined ? [] : tones.filter((p) => p <= melodyPitch - 3);
        add(s, span, below.at(-1) ?? voice(1), 8);
      }
    }
  }
  return evs;
}

function bassPart(ctx: Ctx, track: Track): Ev[] {
  const rng = mulberry32(hashSeed(ctx.seed, ctx.mood, 'bass'));
  const { lo, hi } = trackRange(track, 3, 16);
  const ladder = ladderOf(ctx, lo, hi);
  const shape = pick(rng, BASS[ctx.mood]).slice(0, ctx.stepsPerBar / 2);
  const vel = ctx.mood === 'calm' ? 13 : 15;
  const evs: Ev[] = [];
  for (let bar = 0; bar < ctx.bars; bar++) {
    const chord = ctx.chords[bar]!;
    const root = lo + mod12(ctx.root + chord[0]! - lo);
    const fifthPc = chord[2] ?? chord[1] ?? chord[0]!;
    let fifth = root + mod12(fifthPc - chord[0]!);
    if (fifth > hi) fifth -= 12;
    if (fifth < lo) fifth = root;
    const octave = root + 12 <= hi ? root + 12 : root;
    const at = bar * ctx.stepsPerBar;
    let last: Ev | undefined;
    [...shape].forEach((token, i) => {
      if (token === '-') {
        if (last) last.len += 2;
      } else if (token === '.') {
        last = undefined;
      } else {
        last = { step: at + i * 2, len: 2, pitch: token === '5' ? fifth : token === '8' ? octave : root, vel };
        evs.push(last);
      }
    });
    // Lead into the next chord from a scale step away.
    const next = ctx.chords[bar + 1];
    if (next && next[0] !== chord[0] && (ctx.mood === 'adventure' || ctx.mood === 'boss') && rng() < 0.5) {
      const target = nearestWith(ctx, ladder, nearestPitchIndex(ladder, root), [next[0]!]);
      const from = ladder[target + (rng() < 0.5 ? -1 : 1)] ?? ladder[target - 1] ?? ladder[target]!;
      const step = at + ctx.stepsPerBar - 2;
      const kept = evs.filter((e) => e.step < step);
      const prev = kept.at(-1);
      if (prev) prev.len = Math.min(prev.len, step - prev.step);
      evs.length = 0;
      evs.push(...kept, { step, len: 2, pitch: from, vel });
    }
  }
  return evs;
}

interface Hit {
  step: number;
  role: DrumRole;
  vel: number;
}

const PRIORITY: Record<DrumRole, number> = { crash: 5, snare: 4, kick: 3, tom: 3, openHat: 2, hat: 1 };

function drumBar(ctx: Ctx, variant: number): Hit[] {
  const hits: Hit[] = [];
  const add = (step: number, role: DrumRole, vel: number) => hits.push({ step, role, vel });
  const { beats } = ctx;
  for (let beat = 0; beat < beats; beat++) {
    const s = beat * STEPS_PER_BEAT;
    const back = beats === 4 ? beat % 2 === 1 : beat > 0;
    switch (ctx.mood) {
      case 'adventure':
        add(s, 'hat', 8);
        add(s + 2, 'hat', 6);
        if (beat === 0 || (beats === 4 && beat === 2)) add(s, 'kick', 15);
        if (variant === 1 && beat === 1) add(s + 2, 'kick', 13);
        if (variant === 2 && beat === beats - 1) add(s + 2, 'kick', 13);
        if (back) add(s, 'snare', 13);
        break;
      case 'calm':
        add(s, 'hat', 5);
        if (variant === 1) add(s + 2, 'hat', 4);
        if (beat === 0 || (beats === 4 && beat === 2 && variant !== 2)) add(s, 'kick', 13);
        if (beat === beats - 1) add(s, 'snare', 10);
        break;
      case 'tense':
        add(s + 2, 'hat', 7);
        if (variant === 1) {
          add(s + 1, 'hat', 4);
          add(s + 3, 'hat', 4);
        }
        if (beat === 0) add(s, 'kick', 15);
        if (beat === 1) add(s + (beats === 4 ? 3 : 2), 'kick', 13);
        if (beats === 4 && beat === 2 && variant !== 2) add(s + 2, 'kick', 13);
        if (beat === beats - 1 || (variant === 2 && beats === 4 && beat === 1)) add(s, 'snare', 14);
        break;
      case 'boss':
        for (let i = 0; i < STEPS_PER_BEAT; i++) add(s + i, 'hat', i % 2 === 0 ? 8 : 5);
        add(s, 'kick', 15);
        if (variant >= 1 && beat === beats - 1) add(s + 2, 'kick', 13);
        if (variant === 2 && beat === 0) add(s + 3, 'kick', 12);
        if (back) add(s, 'snare', 14);
        break;
    }
  }
  return hits;
}

function drumFill(ctx: Ctx, hits: Hit[]): Hit[] {
  const span = ctx.mood === 'boss' && ctx.beats === 4 ? 8 : 4;
  const from = ctx.stepsPerBar - span;
  const kept = hits.filter((h) => h.step < from || h.role === 'kick');
  const every = ctx.mood === 'calm' ? 2 : 1;
  for (let i = 0; i < span; i += every) {
    if (ctx.mood === 'tense' && i % 4 === 2) continue;
    kept.push({ step: from + i, role: i < span / 2 ? 'snare' : 'tom', vel: 9 + Math.round((5 * i) / span) });
  }
  return kept;
}

/** Drum hits for the noise and/or DPCM track, keyed by track id. */
function drumParts(ctx: Ctx, noise: Track | undefined, dpcm: Track | undefined): Map<string, Ev[]> {
  const rng = mulberry32(hashSeed(ctx.seed, ctx.mood, 'drums'));
  const variant = Math.floor(rng() * 3);
  const nr = noise?.kit ? kitRoles(noise.kit, 'noise') : {};
  const dr = dpcm?.kit ? kitRoles(dpcm.kit, 'dpcm') : {};
  type Target = { track: Track; row: number } | undefined;
  const on = (track: Track | undefined, row: number | undefined): Target =>
    track && row !== undefined ? { track, row } : undefined;
  const route = (role: DrumRole): Target => {
    switch (role) {
      case 'kick':
        return on(dpcm, dr.kick) ?? on(noise, nr.kick);
      case 'snare':
        return on(noise, nr.snare) ?? on(dpcm, dr.snare);
      case 'hat':
        return on(noise, nr.hat ?? nr.openHat);
      case 'openHat':
        return on(noise, nr.openHat ?? nr.hat);
      case 'crash':
        return on(noise, nr.crash ?? nr.openHat);
      case 'tom':
        return on(noise, nr.tom) ?? on(dpcm, dr.tom) ?? route('snare');
    }
  };

  const grid = new Map<string, Map<number, Ev & { prio: number }>>();
  const place = (step: number, role: DrumRole, vel: number) => {
    const target = route(role);
    if (!target) return;
    const cells = grid.get(target.track.id) ?? new Map<number, Ev & { prio: number }>();
    grid.set(target.track.id, cells);
    const current = cells.get(step);
    if (!current || PRIORITY[role] > current.prio) cells.set(step, { step, len: 4, pitch: target.row, vel, prio: PRIORITY[role] });
  };

  for (let bar = 0; bar < ctx.bars; bar++) {
    let hits = drumBar(ctx, variant);
    if (isPhraseEnd(ctx, bar)) hits = drumFill(ctx, hits);
    if (bar > 0 && bar % 4 === 0 && ctx.mood !== 'calm') hits.push({ step: 0, role: 'crash', vel: 13 });
    for (const h of hits) place(bar * ctx.stepsPerBar + h.step, h.role, h.vel);
  }
  // A DPCM kit with no kick still marks each bar.
  if (dpcm && !grid.has(dpcm.id)) {
    const cells = new Map<number, Ev & { prio: number }>();
    for (let bar = 0; bar < ctx.bars; bar++) {
      const step = bar * ctx.stepsPerBar;
      cells.set(step, { step, len: 4, pitch: 0, vel: 15, prio: 0 });
    }
    grid.set(dpcm.id, cells);
  }

  const out = new Map<string, Ev[]>();
  for (const t of [noise, dpcm]) {
    if (t) out.set(t.id, [...(grid.get(t.id)?.values() ?? [])].map(({ step, len, pitch, vel }) => ({ step, len, pitch, vel })));
  }
  return out;
}

const SUGGESTIONS: Record<Mood, { bpm: [number, number]; kinds: ScaleKind[] }> = {
  adventure: { bpm: [110, 135], kinds: ['major', 'major', 'dorian', 'pentatonicMajor'] },
  calm: { bpm: [80, 100], kinds: ['pentatonicMajor', 'major', 'pentatonicMinor'] },
  tense: { bpm: [120, 140], kinds: ['minor', 'phrygian', 'harmonicMinor'] },
  boss: { bpm: [150, 180], kinds: ['harmonicMinor', 'minor', 'phrygian'] },
};

export function suggestSettings(mood: Mood, seed: number): SuggestedSettings {
  const rng = mulberry32(hashSeed(seed, mood, 'suggest'));
  const { bpm, kinds } = SUGGESTIONS[mood];
  return {
    bpm: bpm[0] + Math.floor(rng() * (bpm[1] - bpm[0] + 1)),
    scale: { root: Math.floor(rng() * 12), kind: pick(rng, kinds) },
  };
}

/** A fresh seed for the "roll the dice" button. */
export const newSeed = (): number => Math.floor(Math.random() * 1_000_000);
