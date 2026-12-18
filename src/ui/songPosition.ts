import { getPlayMode } from '../audio/playMode';
import { clipSpans } from '../song/arrangement';
import { useStudio } from '../song/store';
import type { Song } from '../song/types';
import { patternTicks } from '../song/types';

interface Pass {
  patternId: string;
  /** Song tick where this clip starts, and ticks of one pass of its pattern. */
  start: number;
  end: number;
  passTicks: number;
}

function clipAt(song: Song, songTick: number): Pass | null {
  const spans = clipSpans(song);
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]!;
    if (songTick < span.start || songTick >= span.start + span.ticks) continue;
    const clip = song.arrangement[i]!;
    const pattern = song.patterns.find((p) => p.id === clip.patternId);
    if (!pattern) return null;
    return { patternId: clip.patternId, start: span.start, end: span.start + span.ticks, passTicks: patternTicks(pattern, song.beatsPerBar) };
  }
  return null;
}

/** Pattern playing at `songTick`, or null outside the arrangement. */
export function patternAt(song: Song, songTick: number): string | null {
  return clipAt(song, songTick)?.patternId ?? null;
}

/**
 * Where `songTick` falls inside pattern `patternId`: the tick within the current pass, or null if
 * another pattern is playing there.
 */
export function songToPatternTick(song: Song, patternId: string, songTick: number): number | null {
  const clip = clipAt(song, songTick);
  if (!clip || clip.patternId !== patternId || clip.passTicks <= 0) return null;
  return (songTick - clip.start) % clip.passTicks;
}

/**
 * The song tick for `patternTick` of pattern `patternId`: inside the pass that holds `songTick`
 * if that pass is of this pattern, else in the first clip of the pattern; null if it has none.
 */
export function patternToSongTick(song: Song, patternId: string, patternTick: number, songTick: number): number | null {
  const current = clipAt(song, songTick);
  if (current && current.patternId === patternId && current.passTicks > 0) {
    const passStart = current.start + Math.floor((songTick - current.start) / current.passTicks) * current.passTicks;
    return passStart + Math.min(Math.max(patternTick, 0), current.passTicks);
  }
  const spans = clipSpans(song);
  const index = song.arrangement.findIndex((c) => c.patternId === patternId);
  const span = spans[index];
  return span ? span.start + Math.min(Math.max(patternTick, 0), span.ticks) : null;
}

/** A transport tick as the pattern views draw it: unchanged in pattern mode; in song mode, null outside the selected pattern. */
export function viewTick(tick: number): number | null {
  if (getPlayMode() !== 'song') return tick;
  const { song, selectedPatternId } = useStudio.getState();
  return songToPatternTick(song, selectedPatternId, tick);
}

/** A tick of the selected pattern as a transport tick (inverse of `viewTick`, near `current`); null if it does not play. */
export function transportTick(tick: number, current: number): number | null {
  if (getPlayMode() !== 'song') return tick;
  const { song, selectedPatternId } = useStudio.getState();
  return patternToSongTick(song, selectedPatternId, tick, current);
}
