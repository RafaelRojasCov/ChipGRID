// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { strings } from '../../i18n';
import { createSong } from '../../song/factory';
import { useStudio } from '../../song/store';
import { percentFromKey, percentFromY } from './fader';
import { Mixer } from './Mixer';

const studio = () => useStudio.getState();

beforeEach(() => {
  studio().replaceSong(createSong());
  render(<Mixer />);
});
afterEach(cleanup);

test('fader helpers map pointer and keys to percent', () => {
  expect(percentFromY(100, 100, 200)).toBe(100);
  expect(percentFromY(300, 100, 200)).toBe(0);
  expect(percentFromY(200, 100, 200)).toBe(50);
  expect(percentFromKey('ArrowUp', true, 95)).toBe(100);
  expect(percentFromKey('Home', false, 40)).toBe(0);
  expect(percentFromKey('a', false, 40)).toBeNull();
});

test('master fader edits masterVolume as one undo step', () => {
  const master = screen.getByRole('slider', { name: strings.mixer.volume(strings.mixer.master) });
  fireEvent.keyDown(master, { key: 'ArrowDown', shiftKey: true });
  expect(studio().song.masterVolume).toBe(90);
  expect(master.getAttribute('aria-valuetext')).toBe('90 %');
  act(() => studio().undo());
  expect(studio().song.masterVolume).toBe(100);
});

test('mute and solo flip the track', () => {
  const name = studio().song.tracks[0]!.name;
  fireEvent.click(screen.getByRole('button', { name: strings.mixer.mute(name) }));
  fireEvent.click(screen.getByRole('button', { name: strings.mixer.solo(name) }));
  expect(studio().song.tracks[0]).toMatchObject({ muted: true, solo: true });
});
