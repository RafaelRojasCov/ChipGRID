// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { strings } from '../i18n';
import type { SaveRequest } from './save/saveTypes';
import { examplePackText } from '../song/fixtures/examplePack';
import { findPreset } from '../song/presets';

const files = vi.hoisted(() => ({ open: vi.fn(), save: vi.fn(), openBinary: vi.fn(), writeTarget: vi.fn() }));
/** La ventana de guardado: guarda el paquete con el nombre propuesto. */
const askSave = vi.hoisted(() =>
  vi.fn(async (request: SaveRequest) => {
    const target = { format: 'pack', fileName: `${request.names.pack}.chipgridpack`, path: null, sampleRate: 44100 } as const;
    await request.perform(target, () => {}, new AbortController().signal);
    return target;
  }),
);
vi.mock('./appSession', () => ({ files, askSave }));

const { PacksDialog } = await import('./PacksDialog');
const { packLibrary, userSounds } = await import('./packActions');

const t = strings.packs;
const onClose = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(async () => {
  cleanup();
  for (const pack of packLibrary.store.getState().packs) await packLibrary.uninstall(pack.id);
});

const show = () => render(<PacksDialog open onClose={onClose} />);
const install = (text = examplePackText()) => act(async () => void (await packLibrary.install(text, 'a.chipgridpack')));

test('sin paquetes lo dice y ofrece instalar uno', () => {
  show();
  const dialog = screen.getByRole('dialog', { name: t.title });
  expect((dialog as HTMLDialogElement).open).toBe(true);
  expect(screen.getByText(t.empty)).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: t.install }));
});

test('lista los instalados con su nombre, autor, versión y número de sonidos', async () => {
  await install();
  show();
  const list = screen.getByRole('list', { name: t.list });
  const item = within(list).getByRole('listitem');
  expect(within(item).getByRole('heading', { name: 'Sonidos extra' })).toBeTruthy();
  expect(item.textContent).toContain('de ChipGRID · versión 1.0 · 6 sonidos');
});

test('desinstalar pide confirmación; cancelar no quita nada', async () => {
  await install();
  show();
  fireEvent.click(screen.getByRole('button', { name: t.uninstallLabel('Sonidos extra') }));
  expect(screen.getByText(t.confirmUninstall('Sonidos extra'))).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: t.confirm }));
  fireEvent.click(screen.getByRole('button', { name: t.cancel }));
  expect(packLibrary.store.getState().packs).toHaveLength(1);
  expect(screen.queryByText(t.confirmUninstall('Sonidos extra'))).toBeNull();
});

test('confirmar desinstala, lo dice y los sonidos salen de la biblioteca', async () => {
  await install();
  show();
  fireEvent.click(screen.getByRole('button', { name: t.uninstallLabel('Sonidos extra') }));
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: t.confirm })));
  expect(packLibrary.store.getState().packs).toEqual([]);
  expect(findPreset('pack:sonidos-extra/bongo')).toBeUndefined();
  expect(screen.getByTestId('packs-status').textContent).toBe(t.uninstalled('Sonidos extra'));
  expect(screen.getByText(t.empty)).toBeTruthy();
});

test('instalar desde el diálogo abre el selector de paquetes y dice el resultado', async () => {
  files.open.mockResolvedValue({ name: 'extra.chipgridpack', text: examplePackText(), handle: null });
  show();
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: t.install })));
  expect(files.open).toHaveBeenCalledWith('pack');
  expect(screen.getByTestId('packs-status').textContent).toContain(t.installed('Sonidos extra', '1.0', '6 sonidos'));
  expect(screen.getByRole('heading', { name: 'Sonidos extra' })).toBeTruthy();
});

test('reinstalar otra versión la actualiza y lo dice', async () => {
  await install();
  const newer = JSON.parse(examplePackText()) as Record<string, unknown>;
  newer.version = '1.1';
  files.open.mockResolvedValue({ name: 'extra.chipgridpack', text: JSON.stringify(newer), handle: null });
  show();
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: t.install })));
  expect(screen.getByTestId('packs-status').textContent).toContain(t.updated('Sonidos extra', '1.0', '1.1', '6 sonidos'));
  expect(screen.getByRole('listitem').textContent).toContain('versión 1.1');
});

test('cancelar el selector no dice nada', async () => {
  files.open.mockResolvedValue(null);
  show();
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: t.install })));
  expect(screen.getByTestId('packs-status').textContent).toBe('');
});

test('Escape y Cerrar lo cierran', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: t.close }));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(onClose).toHaveBeenCalledTimes(2);
});

const addSound = () =>
  act(async () => {
    await userSounds.add({
      category: 'melodias',
      pitch: 60,
      instrument: {
        id: 'x',
        name: 'Chispa',
        kind: 'pulse',
        volume: { values: [15], loop: -1, release: -1 },
        arpeggio: { values: [0], loop: -1, release: -1 },
        pitch: { values: [0], loop: -1, release: -1 },
        timbre: { values: [2], loop: -1, release: -1 },
      },
    });
  });
const clearSounds = async () => {
  for (const sound of [...userSounds.store.getState().sounds]) await userSounds.remove(sound.id);
};

test('Mis sonidos sale arriba con su cuenta y sin Desinstalar', async () => {
  await addSound();
  await install();
  show();
  const mine = screen.getByRole('region', { name: strings.exportPack.mine });
  expect(mine.textContent).toContain('1 sonido');
  expect(within(mine).queryByRole('button', { name: /Desinstalar/ })).toBeNull();
  expect(mine.compareDocumentPosition(screen.getByRole('list', { name: t.list })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect((within(mine).getByRole('button', { name: strings.exportPack.button }) as HTMLButtonElement).getAttribute('aria-disabled')).toBeNull();
  await clearSounds();
});

test('con 0 sonidos, Exportar paquete está deshabilitado y explica por qué', () => {
  show();
  const button = screen.getByRole('button', { name: strings.exportPack.button });
  expect(button.getAttribute('aria-disabled')).toBe('true');
  expect(screen.getByText(strings.exportPack.empty)).toBeTruthy();
  expect(button.getAttribute('aria-describedby')).toBe(screen.getByText(strings.exportPack.empty).id);
  fireEvent.click(button);
  expect(screen.queryByRole('heading', { name: strings.exportPack.title })).toBeNull();
});

test('con el formulario de exportar abierto, el diálogo sigue teniendo nombre', async () => {
  await addSound();
  const { container } = show();
  fireEvent.click(screen.getByRole('button', { name: strings.exportPack.button }));
  const dialog = container.querySelector('dialog')!;
  const label = document.getElementById(dialog.getAttribute('aria-labelledby') ?? '');
  expect(label?.textContent).toBe(strings.exportPack.title);
  await clearSounds();
});

test('Exportar paquete abre el formulario; guardar vuelve a la lista y lo dice', async () => {
  await addSound();
  show();
  fireEvent.click(screen.getByRole('button', { name: strings.exportPack.button }));
  expect(screen.getByRole('heading', { name: strings.exportPack.title })).toBeTruthy();
  fireEvent.change(screen.getByLabelText(strings.exportPack.name), { target: { value: 'Mi paquete' } });
  fireEvent.change(screen.getByLabelText(strings.exportPack.author), { target: { value: 'Ana' } });
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: strings.exportPack.save })));
  expect(askSave).toHaveBeenCalledWith(expect.objectContaining({ formats: ['pack'], names: { pack: 'Mi paquete' } }));
  expect(files.writeTarget).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'Mi paquete.chipgridpack' }), expect.any(Uint8Array), 'application/json');
  expect(screen.queryByRole('heading', { name: strings.exportPack.title })).toBeNull();
  expect(screen.getByTestId('packs-status').textContent).toBe(strings.exportPack.saved('Mi paquete.chipgridpack', 1));
  await clearSounds();
});
