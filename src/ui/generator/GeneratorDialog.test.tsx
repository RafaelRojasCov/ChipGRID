// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { strings } from '../../i18n';
import type { Pattern, Song } from '../../song/types';

const gen = vi.hoisted(() => ({ generatePattern: vi.fn() }));
vi.mock('../../song/generate', () => ({
  MOODS: ['adventure', 'calm', 'tense', 'boss'],
  generatePattern: gen.generatePattern,
  suggestSettings: () => ({ bpm: 90, scale: { root: 0, kind: 'minor' } }),
  newSeed: () => 4242,
}));
const { useStudio } = await import('../../song/store');
const { GeneratorButton } = await import('./GeneratorDialog');
const t = strings.generator;

beforeEach(() => {
  gen.generatePattern.mockReset();
  gen.generatePattern.mockImplementation((song: Song, pattern: Pattern) => {
    pattern.notes.push({ id: 'n1', trackId: song.tracks[0]!.id, start: 0, length: 1, pitch: 60, velocity: 100 });
  });
});
afterEach(cleanup);

const open = () => {
  render(<GeneratorButton />);
  fireEvent.click(screen.getByRole('button', { name: t.open }));
};

test('the button opens the modal dialog', () => {
  open();
  expect(document.querySelector('dialog')!.open).toBe(true);
  expect(screen.getByRole('heading').textContent).toBe(t.title);
});

test('Generate calls the engine once and is a single undo step', () => {
  open();
  const before = useStudio.getState().song.patterns.find((p) => p.id === useStudio.getState().selectedPatternId)!.notes.length;
  fireEvent.click(screen.getByRole('button', { name: t.generate }));
  expect(gen.generatePattern).toHaveBeenCalledTimes(1);
  expect(gen.generatePattern.mock.calls[0]![2]).toMatchObject({ seed: 4242, mood: 'adventure' });
  expect(screen.getByRole('status').textContent).toBe(t.done(4242));
  const notes = () => useStudio.getState().song.patterns.find((p) => p.id === useStudio.getState().selectedPatternId)!.notes;
  expect(notes().length).toBe(before + 1);
  useStudio.getState().undo();
  expect(notes().length).toBe(before);
});

test('kept tracks are passed as locked', () => {
  open();
  const track = useStudio.getState().song.tracks[1]!;
  fireEvent.click(screen.getByRole('checkbox', { name: t.keepTrack(track.name) }));
  fireEvent.click(screen.getByRole('button', { name: t.generate }));
  expect([...gen.generatePattern.mock.calls[0]![2].locked]).toEqual([track.id]);
});
