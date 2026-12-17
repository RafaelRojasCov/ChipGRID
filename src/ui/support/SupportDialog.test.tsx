// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { strings } from '../../i18n';
import { DISMISSED_KEY, SupportDialog } from './SupportDialog';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const show = () => {
  render(<SupportDialog />);
  act(() => void vi.advanceTimersByTime(2100));
};
const t = strings.support;

test('opens after the delay with the three actions, and closing with the box persists the flag', () => {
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
