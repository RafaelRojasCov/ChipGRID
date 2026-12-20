import { afterEach, expect, test, vi } from 'vitest';
import type { FolderPort } from '../../platform/folders';
import type { SaveRequest, SaveTarget } from './saveTypes';
import { saveUi, useSaveUi } from './saveUi';

const request = (initial: SaveRequest['initial'] = 'song'): SaveRequest => ({
  formats: ['song', 'wav', 'mp3'],
  initial,
  names: { song: 'Aventura' },
  audioDisabled: false,
  perform: vi.fn(async () => {}),
});

const target: SaveTarget = { format: 'song', fileName: 'Aventura.chipgrid', path: '/a/Aventura.chipgrid', sampleRate: 44100 };

afterEach(() => {
  useSaveUi.getState().pending?.resolve(null);
  saveUi.setFolders(null);
});

test('ask abre la petición y espera el destino', async () => {
  const req = request();
  const answer = saveUi.ask(req);
  const pending = useSaveUi.getState().pending!;
  expect(pending.request).toBe(req);
  pending.resolve(target);
  expect(await answer).toBe(target);
  expect(useSaveUi.getState().pending).toBeNull();
});

test('una petición nueva cancela la anterior con null', async () => {
  const first = saveUi.ask(request());
  const second = saveUi.ask(request('wav'));
  expect(await first).toBeNull();
  expect(useSaveUi.getState().pending?.request.initial).toBe('wav');
  useSaveUi.getState().pending!.resolve(null);
  expect(await second).toBeNull();
});

test('responder a una petición ya sustituida no cierra la nueva', async () => {
  void saveUi.ask(request());
  const old = useSaveUi.getState().pending!;
  void saveUi.ask(request('wav'));
  old.resolve(target);
  expect(useSaveUi.getState().pending?.request.initial).toBe('wav');
});

test('cada petición lleva su número, para empezar de cero', () => {
  void saveUi.ask(request());
  const a = useSaveUi.getState().pending!.id;
  void saveUi.ask(request());
  expect(useSaveUi.getState().pending!.id).not.toBe(a);
});

test('setFolders guarda el puerto de carpetas', () => {
  const port = {} as FolderPort;
  saveUi.setFolders(port);
  expect(useSaveUi.getState().folders).toBe(port);
  saveUi.setFolders(null);
  expect(useSaveUi.getState().folders).toBeNull();
});
