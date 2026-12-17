// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest';
import { getLocale, setLocale, strings } from './index';
import { startLocaleSync } from './sync';

afterEach(() => setLocale('es', { persist: false }));

it('keeps lang and title in step with the language', () => {
  const stop = startLocaleSync();
  expect(document.documentElement.lang).toBe('es');
  setLocale('en', { persist: false });
  expect(document.documentElement.lang).toBe(getLocale());
  expect(document.title).toBe(strings.app.title);
  stop();
});
