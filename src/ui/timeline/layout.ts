import { ticksToSeconds } from '../../audio/clock';
import { clipSpans } from '../../song/arrangement';
import type { Song } from '../../song/types';
import { TICKS_PER_BEAT } from '../../song/types';

/** Width of one bar in px, before the minimum width applies. */
export const PX_PER_BAR = 40;
/** A block never gets narrower than this, so its name and repeat stay readable. */
export const MIN_BLOCK_WIDTH = 64;
export const BLOCK_GAP = 2;

export interface Block {
  clipId: string;
  patternId: string;
  index: number;
  /** In px, from the start of the track. */
  left: number;
  width: number;
  startTick: number;
  ticks: number;
  /** Bar number (from 1) in which the block starts. */
  startBar: number;
}

/** Colors a pattern can take: light enough for dark text (>= 4.5:1 against `--color-on-color`). */
export const PATTERN_COLORS = [
  '#3cbcfc',
  '#58d854',
  '#f8b800',
  '#fc7ca4',
  '#c6a8f8',
  '#fc9838',
  '#a4e4fc',
  '#b8f818',
] as const;

/** Stable color of a pattern: by its position in the song, so renaming never changes it. */
export function patternColor(patterns: readonly { id: string }[], patternId: string): string {
  const index = patterns.findIndex((p) => p.id === patternId);
  return PATTERN_COLORS[(index < 0 ? 0 : index) % PATTERN_COLORS.length]!;
}

export function blockWidth(ticks: number, beatsPerBar: number): number {
  const bars = ticks / (beatsPerBar * TICKS_PER_BEAT);
  return Math.max(MIN_BLOCK_WIDTH, Math.round(bars * PX_PER_BAR));
}

export function layoutBlocks(song: Pick<Song, 'arrangement' | 'patterns' | 'beatsPerBar'>): Block[] {
  const barTicks = song.beatsPerBar * TICKS_PER_BEAT;
  let left = 0;
  return clipSpans(song as Song).map((span, index) => {
    const clip = song.arrangement[index]!;
    const width = blockWidth(span.ticks, song.beatsPerBar);
    const block: Block = {
      clipId: clip.id,
      patternId: clip.patternId,
      index,
      left,
      width,
      startTick: span.start,
      ticks: span.ticks,
      startBar: Math.floor(span.start / barTicks) + 1,
    };
    left += width + BLOCK_GAP;
    return block;
  });
}

export function trackWidth(blocks: readonly Block[]): number {
  const last = blocks.at(-1);
  return last ? last.left + last.width : 0;
}

/** x position (px) of a song tick, interpolated inside the block that holds it. */
export function tickToX(blocks: readonly Block[], tick: number): number {
  if (blocks.length === 0) return 0;
  const block = blocks.find((b) => tick < b.startTick + b.ticks) ?? blocks.at(-1)!;
  const fraction = block.ticks > 0 ? Math.min(1, Math.max(0, (tick - block.startTick) / block.ticks)) : 0;
  return block.left + fraction * block.width;
}

/** Final index of the dragged clip when dropped with the pointer at `x`. */
export function dropIndex(blocks: readonly Block[], draggedIndex: number, x: number): number {
  return blocks.filter((b) => b.index !== draggedIndex && b.left + b.width / 2 < x).length;
}

/** Length as `m:ss`. */
export function formatDuration(seconds: number): string {
  const whole = Math.round(Math.max(0, seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function songLength(totalTicks: number, bpm: number, beatsPerBar: number): { bars: number; time: string } {
  return {
    bars: Math.round(totalTicks / (beatsPerBar * TICKS_PER_BEAT)),
    time: formatDuration(ticksToSeconds(totalTicks, bpm)),
  };
}
