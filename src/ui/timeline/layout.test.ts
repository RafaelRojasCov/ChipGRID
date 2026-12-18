import { describe, expect, test } from 'vitest';
import { createPattern, createSong } from '../../song/factory';
import { TICKS_PER_BEAT } from '../../song/types';
import { blockWidth, dropIndex, formatDuration, layoutBlocks, MIN_BLOCK_WIDTH, PATTERN_COLORS, patternColor, PX_PER_BAR, tickToX } from './layout';

function song() {
  const s = createSong();
  s.patterns = [createPattern('A', 4), createPattern('B', 1)];
  s.arrangement = [
    { id: 'c1', patternId: s.patterns[0]!.id, repeat: 2 },
    { id: 'c2', patternId: s.patterns[1]!.id, repeat: 1 },
  ];
  return s;
}

describe('timeline layout', () => {
  test('widths follow the length, with a minimum, and blocks sit one after another', () => {
    const s = song();
    const [a, b] = layoutBlocks(s);
    expect(a!.width).toBe(8 * PX_PER_BAR);
    expect(b!.width).toBe(MIN_BLOCK_WIDTH);
    expect(b!.left).toBeGreaterThan(a!.left + a!.width);
    expect(a!.startBar).toBe(1);
    expect(b!.startBar).toBe(9);
    expect(blockWidth(0, 4)).toBe(MIN_BLOCK_WIDTH);
  });

  test('colors are stable per pattern and wrap around', () => {
    const s = song();
    expect(patternColor(s.patterns, s.patterns[0]!.id)).toBe(PATTERN_COLORS[0]);
    expect(patternColor(s.patterns, s.patterns[1]!.id)).toBe(PATTERN_COLORS[1]);
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}` }));
    expect(patternColor(many, 'p8')).toBe(PATTERN_COLORS[0]);
  });

  test('tick to x, drop index and duration', () => {
    const blocks = layoutBlocks(song());
    expect(tickToX(blocks, 0)).toBe(0);
    expect(tickToX(blocks, 4 * 4 * TICKS_PER_BEAT)).toBeCloseTo(blocks[0]!.width / 2);
    expect(dropIndex(blocks, 0, blocks[1]!.left + blocks[1]!.width)).toBe(1);
    expect(dropIndex(blocks, 0, 0)).toBe(0);
    expect(formatDuration(65)).toBe('1:05');
  });
});
