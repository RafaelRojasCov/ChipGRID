import { expect, test } from 'vitest';
import { originText, REPO, supportUrl } from './links';

const desktop = { kind: 'desktop', os: 'macOS', osVersion: '15.2', arch: 'aarch64', appVersion: '0.1.0' } as const;

test('the origin states app, version, OS and language', () => {
  expect(originText(desktop, 'es')).toBe('ChipGRID app (desktop) · v0.1.0 · macOS 15.2 (aarch64) · language: es');
  expect(originText({ kind: 'web', os: 'Linux', browser: 'Firefox 130' }, 'en')).toBe(
    'ChipGRID app (web) · Firefox 130 · Linux · language: en',
  );
});

test('star goes to the repo; feedback and issue prefill template, title and encoded origin', () => {
  expect(supportUrl('star', 'x')).toBe(REPO);
  const url = new URL(supportUrl('issue', originText(desktop, 'es')));
  expect(url.pathname).toBe('/RafaelRojasCov/ChipGRID/issues/new');
  expect(url.searchParams.get('template')).toBe('app-bug.yml');
  expect(url.searchParams.get('title')).toBe('[Bug] ');
  expect(url.searchParams.get('origin')).toContain('macOS 15.2');
  expect(new URL(supportUrl('feedback', 'o')).searchParams.get('template')).toBe('app-feedback.yml');
});
