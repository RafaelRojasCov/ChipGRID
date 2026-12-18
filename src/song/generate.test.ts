import { describe, expect, test } from 'vitest';
import { createNote, createPattern, createSong } from './factory';
import { generatePattern, MOODS, type Mood, suggestSettings } from './generate';
import { pitchRange } from './notes';
import { inScale, SCALE_INTERVALS } from './scales';
import { isDrumKind, type Pattern, patternTicks, type ScaleKind, type Song, TICKS_PER_STEP } from './types';

function setup(opts: { bars?: number; beats?: 3 | 4; kind?: ScaleKind; root?: number } = {}) {
  const song = createSong();
  song.beatsPerBar = opts.beats ?? 4;
  song.scale = { root: opts.root ?? 0, kind: opts.kind ?? 'major' };
  const pattern = createPattern('P', opts.bars ?? 4);
  song.patterns = [pattern];
  return { song, pattern };
}

const content = (p: Pattern) =>
  p.notes.map(({ trackId, start, length, pitch, velocity }) => ({ trackId, start, length, pitch, velocity }));

function problems(song: Song, p: Pattern): string[] {
  const out: string[] = [];
  const ticks = patternTicks(p, song.beatsPerBar);
  for (const t of song.tracks) {
    const notes = p.notes.filter((n) => n.trackId === t.id).sort((a, b) => a.start - b.start);
    const range = pitchRange(t);
    notes.forEach((n, i) => {
      if (n.start % TICKS_PER_STEP || n.length % TICKS_PER_STEP || n.length <= 0) out.push(`${t.name}: off grid`);
      if (n.start < 0 || n.start + n.length > ticks) out.push(`${t.name}: outside pattern`);
      if (n.pitch < range.min || n.pitch > range.max) out.push(`${t.name}: pitch ${n.pitch} out of range`);
      if (!isDrumKind(t.kind) && !inScale(n.pitch, song.scale)) out.push(`${t.name}: ${n.pitch} not in scale`);
      if (n.velocity < 1 || n.velocity > 15 || !Number.isInteger(n.velocity)) out.push(`${t.name}: velocity`);
      const next = notes[i + 1];
      if (next && next.start < n.start + n.length) out.push(`${t.name}: overlap at ${n.start}`);
    });
  }
  return out;
}

describe('generatePattern', () => {
  test('same settings and seed give the same music', () => {
    const a = setup();
    const b = setup();
    // Match track ids so the contents can be compared.
    b.song.tracks.forEach((t, i) => (t.id = a.song.tracks[i]!.id));
    generatePattern(a.song, a.pattern, { seed: 42, mood: 'adventure' });
    generatePattern(b.song, b.pattern, { seed: 42, mood: 'adventure' });
    expect(content(a.pattern)).toEqual(content(b.pattern));
    expect(a.pattern.notes.length).toBeGreaterThan(20);
  });

  test('different seeds and moods give different music', () => {
    const results = new Set<string>();
    for (const mood of MOODS) {
      for (const seed of [1, 2, 3]) {
        const { song, pattern } = setup();
        generatePattern(song, pattern, { seed, mood });
        results.add(JSON.stringify(content(pattern).map(({ trackId, ...n }) => [song.tracks.findIndex((t) => t.id === trackId), n])));
      }
    }
    expect(results.size).toBe(12);
  });

  test('every mood, scale, length and meter gives valid notes on every track', () => {
    const kinds = Object.keys(SCALE_INTERVALS) as ScaleKind[];
    for (const mood of MOODS) {
      for (const kind of kinds) {
        for (const bars of [1, 2, 4, 8, 16]) {
          for (const beats of [3, 4] as const) {
            const { song, pattern } = setup({ bars, beats, kind, root: (bars + kinds.indexOf(kind)) % 12 });
            generatePattern(song, pattern, { seed: bars * 7 + beats, mood });
            expect(problems(song, pattern), `${mood} ${kind} ${bars}x${beats}`).toEqual([]);
            for (const t of song.tracks) {
              expect(pattern.notes.some((n) => n.trackId === t.id), `${mood} ${kind} ${t.name}`).toBe(true);
            }
          }
        }
      }
    }
  });

  test('locked tracks keep their notes; the rest are replaced; other patterns and overrides are untouched', () => {
    const { song, pattern } = setup();
    const [melody, harmony] = song.tracks;
    const other = createPattern('Other', 1);
    other.notes = [createNote({ trackId: harmony!.id, start: 0, length: 24, pitch: 64 })];
    song.patterns.push(other);
    const kept = createNote({ trackId: melody!.id, start: 0, length: 96, pitch: 61 });
    const dropped = createNote({ trackId: harmony!.id, start: 0, length: 96, pitch: 61 });
    pattern.notes = [kept, dropped];
    pattern.overrides = { [melody!.id]: melody!.instrument! };
    const otherBefore = structuredClone(other);

    generatePattern(song, pattern, { seed: 9, mood: 'boss', locked: new Set([melody!.id]) });

    expect(pattern.notes.filter((n) => n.trackId === melody!.id)).toEqual([kept]);
    expect(pattern.notes.find((n) => n.id === dropped.id)).toBeUndefined();
    expect(pattern.notes.some((n) => n.trackId === harmony!.id)).toBe(true);
    expect(other).toEqual(otherBefore);
    expect(pattern.overrides[melody!.id]).toBe(melody!.instrument);
  });

  test('locking a track does not change what the others get', () => {
    const a = setup();
    const b = setup();
    b.song.tracks.forEach((t, i) => (t.id = a.song.tracks[i]!.id));
    generatePattern(a.song, a.pattern, { seed: 5, mood: 'tense' });
    generatePattern(b.song, b.pattern, { seed: 5, mood: 'tense', locked: new Set([a.song.tracks[2]!.id]) });
    const without = (p: Pattern) => content(p).filter((n) => n.trackId !== a.song.tracks[2]!.id);
    expect(without(b.pattern)).toEqual(without(a.pattern));
  });

  test('drum hits stay on kit rows and use the roles of the kit', () => {
    const { song, pattern } = setup({ bars: 4 });
    const noise = song.tracks.find((t) => t.kind === 'noise')!;
    const samples = song.tracks.find((t) => t.kind === 'dpcm')!;
    generatePattern(song, pattern, { seed: 3, mood: 'adventure' });
    const noiseRows = new Set(pattern.notes.filter((n) => n.trackId === noise.id).map((n) => n.pitch));
    // Default kit: row 0 snare, row 1 hi-hat; the kick goes to the DPCM kit.
    expect([...noiseRows].sort()).toEqual([0, 1]);
    const kicks = pattern.notes.filter((n) => n.trackId === samples.id);
    expect(kicks.every((n) => n.pitch === 0)).toBe(true);
    expect(kicks.some((n) => n.start === 0)).toBe(true);
  });

  test('custom track layouts: a pulse bass and no harmony track', () => {
    const { song, pattern } = setup();
    song.tracks = song.tracks.filter((t) => t.kind !== 'triangle' && t.name !== 'Armonía');
    song.tracks.push({ ...song.tracks[0]!, id: 'low', name: 'Low', basePitch: 36 });
    generatePattern(song, pattern, { seed: 11, mood: 'calm' });
    expect(problems(song, pattern)).toEqual([]);
    const low = pattern.notes.filter((n) => n.trackId === 'low');
    expect(low.length).toBeGreaterThan(0);
    expect(Math.max(...low.map((n) => n.pitch))).toBeLessThan(60);
  });
});

describe('suggestSettings', () => {
  test('tempo and scale suit the mood and vary with the seed', () => {
    const ranges: Record<Mood, [number, number]> = { calm: [80, 100], adventure: [110, 135], tense: [120, 140], boss: [150, 180] };
    for (const mood of MOODS) {
      const seen = new Set<string>();
      for (let seed = 0; seed < 30; seed++) {
        const s = suggestSettings(mood, seed);
        expect(s).toEqual(suggestSettings(mood, seed));
        expect(s.bpm).toBeGreaterThanOrEqual(ranges[mood][0]);
        expect(s.bpm).toBeLessThanOrEqual(ranges[mood][1]);
        expect(Number.isInteger(s.scale.root) && s.scale.root >= 0 && s.scale.root < 12).toBe(true);
        expect(SCALE_INTERVALS[s.scale.kind]).toBeDefined();
        seen.add(JSON.stringify(s));
      }
      expect(seen.size).toBeGreaterThan(10);
    }
  });
});
