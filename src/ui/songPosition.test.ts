import { expect, test } from 'vitest';
import { createPattern, createSong } from '../song/factory';
import { patternTicks } from '../song/types';
import { patternToSongTick, songToPatternTick } from './songPosition';

test('maps song ticks to the selected pattern and back, per pass', () => {
  const song = createSong();
  const a = song.patterns[0]!;
  const b = createPattern('B', 2);
  song.patterns.push(b);
  song.arrangement = [
    { id: 'c1', patternId: a.id, repeat: 2 },
    { id: 'c2', patternId: b.id, repeat: 1 },
  ];
  const pass = patternTicks(a, song.beatsPerBar);
  expect(songToPatternTick(song, a.id, pass + 10)).toBe(10);
  expect(songToPatternTick(song, b.id, pass + 10)).toBeNull();
  expect(songToPatternTick(song, b.id, 2 * pass + 5)).toBe(5);
  expect(patternToSongTick(song, a.id, 7, pass + 50)).toBe(pass + 7);
  expect(patternToSongTick(song, a.id, 7, 2 * pass + 1)).toBe(7);
});
