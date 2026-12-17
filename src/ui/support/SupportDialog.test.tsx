// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { strings } from '../../i18n';
import { DISMISSED_KEY, LAST_SHOWN_KEY, MAX_DELAY_MS, MIN_DELAY_MS, SupportDialog, dayOf } from './SupportDialog';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const show = (ms = MAX_DELAY_MS + 100) => {
  render(<SupportDialog />);
  act(() => void vi.advanceTimersByTime(ms));
};
const t = strings.support;

test('opens after 5 to 10 minutes with the three actions, and closing with the box persists the flag', () => {
  show();
  expect(document.querySelector('dialog')!.open).toBe(true);
  for (const key of ['star', 'feedback', 'issue'] as const) screen.getByRole('button', { name: t[key].label });
  fireEvent.click(screen.getByRole('checkbox', { name: t.dontShowAgain }));
  fireEvent.click(screen.getByRole('button', { name: t.close }));
  expect(localStorage.getItem(DISMISSED_KEY)).toBe('1');
  expect(document.querySelector('dialog')!.open).toBe(false);
});

test('closing without the box keeps it coming back', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: t.close }));
  expect(localStorage.getItem(DISMISSED_KEY)).toBeNull();
});

test('does not open when dismissed forever', () => {
  localStorage.setItem(DISMISSED_KEY, '1');
  show();
  expect(document.querySelector('dialog')!.open).toBe(false);
});

test('stays closed before the 5 minutes are up', () => {
  show(MIN_DELAY_MS - 1000);
  expect(document.querySelector('dialog')!.open).toBe(false);
});

test('shows once a day: it records the day, and a later launch the same day stays quiet', () => {
  show();
  expect(localStorage.getItem(LAST_SHOWN_KEY)).toBe(dayOf(new Date()));
  cleanup();
  show();
  expect(document.querySelector('dialog')!.open).toBe(false);
});

test('comes back the next day', () => {
  localStorage.setItem(LAST_SHOWN_KEY, '2000-01-01');
  show();
  expect(document.querySelector('dialog')!.open).toBe(true);
});
