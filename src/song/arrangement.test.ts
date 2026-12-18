import { describe, expect, test } from 'vitest';
import {
  addClip,
  clipSpans,
  duplicateClip,
  moveClip,
  pruneClips,
  removeClip,
  setClipPattern,
  setClipRepeat,
  songTicks,
} from './arrangement';
import { createPattern, createSong } from './factory';
import { MAX_CLIP_REPEAT, MAX_CLIPS, TICKS_PER_BEAT } from './types';

/** Song in 4/4 with patterns A (1 bar) and B (2 bars). */
function setup() {
  const song = createSong();
  song.beatsPerBar = 4;
  song.patterns = [createPattern('A', 1), createPattern('B', 2)];
  const [a, b] = song.patterns.map((p) => p.id) as [string, string];
  const bar = 4 * TICKS_PER_BEAT;
  return { song, a, b, bar, order: () => song.arrangement.map((c) => c.patternId) };
}

describe('timing', () => {
  test('spans and total length count repeats; a missing pattern counts 0', () => {
    const { song, a, b, bar } = setup();
    expect(songTicks(song)).toBe(0);
    const c1 = addClip(song, a)!;
    const c2 = addClip(song, b)!;
    setClipRepeat(song, c1, 3);
    song.arrangement.push({ id: 'ghost', patternId: 'gone', repeat: 2 });
    expect(clipSpans(song)).toEqual([
      { clipId: c1, start: 0, ticks: 3 * bar },
      { clipId: c2, start: 3 * bar, ticks: 2 * bar },
      { clipId: 'ghost', start: 5 * bar, ticks: 0 },
    ]);
    expect(songTicks(song)).toBe(5 * bar);
  });
});

describe('editing', () => {
  test('add appends or inserts (clamped); unknown pattern and the limit give null', () => {
    const { song, a, b, order } = setup();
    addClip(song, a);
    addClip(song, a);
    addClip(song, b, 1);
    addClip(song, b, -5);
    expect(order()).toEqual([b, a, b, a]);
    expect(addClip(song, 'zzz')).toBeNull();
    song.arrangement = Array.from({ length: MAX_CLIPS }, (_, i) => ({ id: `c${i}`, patternId: a, repeat: 1 }));
    expect(addClip(song, a)).toBeNull();
    expect(duplicateClip(song, 'c0')).toBeNull();
    expect(song.arrangement).toHaveLength(MAX_CLIPS);
  });

  test('move (clamped), remove, duplicate right after, swap pattern', () => {
    const { song, a, b, order } = setup();
    const c1 = addClip(song, a)!;
    const c2 = addClip(song, b)!;
    moveClip(song, c1, 99);
    expect(order()).toEqual([b, a]);
    setClipRepeat(song, c2, 4);
    const copy = duplicateClip(song, c2)!;
    expect(song.arrangement[1]).toEqual({ id: copy, patternId: b, repeat: 4 });
    expect(copy).not.toBe(c2);
    setClipPattern(song, copy, a);
    setClipPattern(song, copy, 'zzz');
    expect(song.arrangement[1]!.patternId).toBe(a);
    removeClip(song, c2);
    expect(song.arrangement.map((c) => c.id)).toEqual([copy, c1]);
  });

  test('repeat is clamped to whole numbers in 1..MAX_CLIP_REPEAT', () => {
    const { song, a } = setup();
    const id = addClip(song, a)!;
    const repeat = () => song.arrangement[0]!.repeat;
    setClipRepeat(song, id, 0);
    expect(repeat()).toBe(1);
    setClipRepeat(song, id, 1000);
    expect(repeat()).toBe(MAX_CLIP_REPEAT);
    setClipRepeat(song, id, 2.6);
    expect(repeat()).toBe(3);
  });

  test('prune drops clips of a given pattern and of missing ones', () => {
    const { song, a, b, order } = setup();
    addClip(song, a);
    addClip(song, b);
    song.arrangement.push({ id: 'ghost', patternId: 'gone', repeat: 1 });
    pruneClips(song);
    expect(order()).toEqual([a, b]);
    pruneClips(song, a);
    expect(order()).toEqual([b]);
  });
});
