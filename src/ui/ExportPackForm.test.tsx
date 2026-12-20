// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { strings } from '../i18n';
import { parsePack } from '../song/pack';
import type { Instrument } from '../song/types';
import type { SaveRequest, SaveTarget } from './save/saveTypes';

const files = vi.hoisted(() => ({ open: vi.fn(), save: vi.fn(), openBinary: vi.fn(), writeTarget: vi.fn() }));
/** La ventana de guardado: escribe (llama a `perform`) con el destino elegido; null = Cancelar. */
const chooser = vi.hoisted(() => ({ pick: null as SaveTarget | null }));
const askSave = vi.hoisted(() =>
  vi.fn(async (request: SaveRequest) => {
    if (chooser.pick) await request.perform(chooser.pick, () => {}, new AbortController().signal);
    return chooser.pick;
  }),
);
vi.mock('./appSession', () => ({ files, askSave }));

const { ExportPackForm } = await import('./ExportPackForm');
const { userSounds, exportUserPack } = await import('./packActions');

const t = strings.exportPack;
const onSaved = vi.fn();
const onCancel = vi.fn();

const macro = (values: number[]) => ({ values, loop: -1, release: -1 });
const pulse = (name: string) => {
  const instrument: Instrument = {
    id: 'x',
    name,
    kind: 'pulse',
    volume: macro([15]),
    arpeggio: macro([0]),
    pitch: macro([0]),
    timbre: macro([2]),
  };
  return { category: 'melodias' as const, instrument, pitch: 60 };
};

const packTarget = (fileName: string): SaveTarget => ({ format: 'pack', fileName, path: `/docs/${fileName}`, sampleRate: 44100 });

beforeEach(async () => {
  vi.clearAllMocks();
  chooser.pick = packTarget('Mi paquete.chipgridpack');
  await userSounds.add(pulse('Chispa'));
  await userSounds.add(pulse('Zumbido'));
});
afterEach(async () => {
  cleanup();
  for (const sound of [...userSounds.store.getState().sounds]) await userSounds.remove(sound.id);
});

const show = () => render(<ExportPackForm sounds={userSounds.store.getState().sounds} onSaved={onSaved} onCancel={onCancel} />);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const fill = () => {
  type(t.name, 'Mi paquete');
  type(t.author, 'Ana');
};
const save = () => act(async () => void fireEvent.click(screen.getByRole('button', { name: t.save })));

test('todos los sonidos vienen marcados y la versión es 1.0', () => {
  show();
  expect((screen.getByRole('checkbox', { name: 'Chispa' }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('checkbox', { name: 'Zumbido' }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByLabelText(t.version) as HTMLInputElement).value).toBe('1.0');
});

test('el id se sugiere con el nombre mientras no se edite a mano', () => {
  show();
  type(t.name, 'Mis Sonidos Ñoños');
  expect((screen.getByLabelText(t.id) as HTMLInputElement).value).toBe('mis-sonidos-nonos');
  type(t.id, 'mio');
  type(t.name, 'Otro nombre');
  expect((screen.getByLabelText(t.id) as HTMLInputElement).value).toBe('mio');
});

test('al guardar abre la ventana solo con Paquete y escribe los sonidos marcados', async () => {
  show();
  fill();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Zumbido' }));
  await save();
  expect(askSave).toHaveBeenCalledTimes(1);
  expect(askSave.mock.calls[0]![0]).toMatchObject({ formats: ['pack'], initial: 'pack', names: { pack: 'Mi paquete' } });
  expect(files.writeTarget).toHaveBeenCalledTimes(1);
  const [target, bytes] = files.writeTarget.mock.calls[0] as [SaveTarget, Uint8Array];
  expect(target.fileName).toBe('Mi paquete.chipgridpack');
  const parsed = parsePack(new TextDecoder().decode(bytes));
  expect(parsed.ok && parsed.pack.sounds.map((s) => s.instrument.name)).toEqual(['Chispa']);
  expect(onSaved).toHaveBeenCalledWith(t.saved('Mi paquete.chipgridpack', 1));
});

test('el aviso dice el nombre elegido en la ventana', async () => {
  chooser.pick = packTarget('Otro nombre.chipgridpack');
  show();
  fill();
  await save();
  expect(onSaved).toHaveBeenCalledWith(t.saved('Otro nombre.chipgridpack', 2));
});

test('un error de exportPack se muestra junto al formulario y no abre la ventana', async () => {
  show();
  type(t.name, 'Mi paquete'); // sin autor
  await save();
  expect(screen.getByRole('alert').textContent).toMatch(/[a-záéíóú]/i);
  expect(askSave).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});

test('sin ningún sonido marcado dice que elijas uno', async () => {
  show();
  fill();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Chispa' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Zumbido' }));
  await save();
  expect(screen.getByRole('alert').textContent).toBe(strings.userSounds.exportNothing);
});

test('si se cancela la ventana, no pasa nada', async () => {
  chooser.pick = null;
  show();
  fill();
  await save();
  expect(screen.getByRole('alert').textContent).toBe('');
  expect(onSaved).not.toHaveBeenCalled();
});

test('exportUserPack devuelve null si se cancela', async () => {
  chooser.pick = null;
  const meta = { id: 'p', name: 'P', version: '1.0', author: 'A', description: '' };
  expect(await exportUserPack(['chispa'], meta)).toBeNull();
  chooser.pick = packTarget('P.chipgridpack');
  expect(await exportUserPack(['chispa'], meta)).toBe(t.saved('P.chipgridpack', 1));
});

test('Cancelar vuelve atrás', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: t.cancel }));
  expect(onCancel).toHaveBeenCalled();
});
