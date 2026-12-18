// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setPlayMode } from '../../audio/playMode';
import { strings } from '../../i18n';
import { createSong } from '../../song/factory';
import { useStudio } from '../../song/store';
import { Timeline } from './Timeline';

vi.mock('../../audio/playback', () => ({ playback: { onFrame: () => () => {} } }));
MotionGlobalConfig.skipAnimations = true;
const t = strings.timeline;

beforeEach(() => {
  const song = createSong();
  useStudio.setState({ song, selectedPatternId: song.patterns[0]!.id, canUndo: false, canRedo: false });
});
afterEach(() => {
  cleanup();
  setPlayMode('pattern');
});

const arrangement = () => useStudio.getState().song.arrangement;

test('adding a pattern puts a clip on the timeline, as one undo step', () => {
  render(<Timeline />);
  fireEvent.click(screen.getByRole('button', { name: t.addCurrent }));
  expect(arrangement()).toHaveLength(1);
  expect(screen.getAllByRole('option')).toHaveLength(1);
  act(() => useStudio.getState().undo());
  expect(arrangement()).toHaveLength(0);
});

test('repeat and remove each change the song in a single undo step', () => {
  render(<Timeline />);
  fireEvent.click(screen.getByRole('button', { name: t.addCurrent }));
  fireEvent.click(screen.getByRole('button', { name: t.moreRepeats }));
  expect(arrangement()[0]!.repeat).toBe(2);
  act(() => useStudio.getState().undo());
  expect(arrangement()[0]!.repeat).toBe(1);

  fireEvent.click(screen.getByRole('button', { name: t.remove }));
  expect(arrangement()).toHaveLength(0);
  act(() => useStudio.getState().undo());
  expect(arrangement()).toHaveLength(1);
});
