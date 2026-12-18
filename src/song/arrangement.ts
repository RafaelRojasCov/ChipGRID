import { newId } from './factory';
import type { Clip, Song } from './types';
import { MAX_CLIP_REPEAT, MAX_CLIPS, patternTicks } from './types';

/**
 * Pure helpers of the song timeline. The functions that take a `Song` are immer recipes: they mutate
 * the draft they receive (call them inside `useStudio.getState().edit(...)`).
 */

/** Ticks of one pass of the clip's pattern; 0 when the pattern no longer exists. */
function clipPassTicks(song: Song, clip: Clip): number {
  const pattern = song.patterns.find((p) => p.id === clip.patternId);
  return pattern ? patternTicks(pattern, song.beatsPerBar) : 0;
}

function clampRepeat(repeat: number): number {
  if (!Number.isFinite(repeat)) return 1;
  return Math.min(MAX_CLIP_REPEAT, Math.max(1, Math.round(repeat)));
}

function clipIndex(song: Song, clipId: string): number {
  return song.arrangement.findIndex((c) => c.id === clipId);
}

/** Total length of the arrangement in ticks (sum of clip pattern ticks times repeats; 0 if empty). */
export function songTicks(song: Song): number {
  return song.arrangement.reduce((sum, clip) => sum + clipPassTicks(song, clip) * clip.repeat, 0);
}

/** Start tick of every clip, in order, with its length in ticks (repeat included). */
export function clipSpans(song: Song): { clipId: string; start: number; ticks: number }[] {
  let start = 0;
  return song.arrangement.map((clip) => {
    const ticks = clipPassTicks(song, clip) * clip.repeat;
    const span = { clipId: clip.id, start, ticks };
    start += ticks;
    return span;
  });
}

/** Appends (or inserts at `at`) a clip of `patternId`, repeat 1. Returns the new clip id, or null at the limit or for an unknown pattern. */
export function addClip(song: Song, patternId: string, at?: number): string | null {
  if (song.arrangement.length >= MAX_CLIPS) return null;
  if (!song.patterns.some((p) => p.id === patternId)) return null;
  const id = newId();
  const length = song.arrangement.length;
  const index = at === undefined ? length : Math.min(length, Math.max(0, Math.trunc(at)));
  song.arrangement.splice(index, 0, { id, patternId, repeat: 1 });
  return id;
}

export function removeClip(song: Song, clipId: string): void {
  const index = clipIndex(song, clipId);
  if (index >= 0) song.arrangement.splice(index, 1);
}

/** Moves a clip to index `to` (clamped). */
export function moveClip(song: Song, clipId: string, to: number): void {
  const from = clipIndex(song, clipId);
  if (from < 0) return;
  const target = Math.min(song.arrangement.length - 1, Math.max(0, Math.trunc(to)));
  if (target === from) return;
  const [clip] = song.arrangement.splice(from, 1);
  song.arrangement.splice(target, 0, clip!);
}

/** Clamped to 1..MAX_CLIP_REPEAT. */
export function setClipRepeat(song: Song, clipId: string, repeat: number): void {
  const clip = song.arrangement[clipIndex(song, clipId)];
  if (!clip) return;
  const next = clampRepeat(repeat);
  if (clip.repeat !== next) clip.repeat = next;
}

/** Inserts a copy of the clip right after it. Returns the new id or null at the limit. */
export function duplicateClip(song: Song, clipId: string): string | null {
  const index = clipIndex(song, clipId);
  if (index < 0 || song.arrangement.length >= MAX_CLIPS) return null;
  const source = song.arrangement[index]!;
  const id = newId();
  song.arrangement.splice(index + 1, 0, { id, patternId: source.patternId, repeat: source.repeat });
  return id;
}

/** Swaps the pattern a clip points to. */
export function setClipPattern(song: Song, clipId: string, patternId: string): void {
  const clip = song.arrangement[clipIndex(song, clipId)];
  if (!clip || clip.patternId === patternId) return;
  if (!song.patterns.some((p) => p.id === patternId)) return;
  clip.patternId = patternId;
}

/** Drops every clip that points to a pattern that no longer exists, or to `patternId` when given. */
export function pruneClips(song: Song, patternId?: string): void {
  const existing = new Set(song.patterns.map((p) => p.id));
  const keep = (clip: Clip) => existing.has(clip.patternId) && clip.patternId !== patternId;
  if (song.arrangement.every(keep)) return;
  song.arrangement = song.arrangement.filter(keep);
}
