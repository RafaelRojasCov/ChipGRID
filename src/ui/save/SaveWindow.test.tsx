// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, type Mock, test, vi } from 'vitest';
import { strings } from '../../i18n';
import { FolderError, type FolderEntry, type FolderListing, type FolderPort, type Place } from '../../platform/folders';
import type { SaveFormat, SaveRequest, SaveTarget } from './saveTypes';

/** IndexedDB falso para las últimas carpetas. */
const idb = vi.hoisted(() => new Map<string, unknown>());
vi.mock('idb-keyval', () => ({
  get: async (key: string) => idb.get(key),
  set: async (key: string, value: unknown) => void idb.set(key, value),
  del: async (key: string) => void idb.delete(key),
}));

MotionGlobalConfig.skipAnimations = true;
const { SaveWindow } = await import('./SaveWindow');
const { saveUi, useSaveUi } = await import('./saveUi');
const { FOLDERS_KEY } = await import('./lastFolders');

const HOME = '/Users/r';
const DOCUMENTS = '/Users/r/Documents';
const MUSIC = '/Users/r/Music';
const CHIPGRID = '/Users/r/Music/ChipGRID';

const dir = (name: string): FolderEntry => ({ name, kind: 'dir' });
const file = (name: string): FolderEntry => ({ name, kind: 'file' });

/** Un disco en memoria: `/Users/r/{Documents,Music/ChipGRID/{Aventura.wav}}`. */
function fakeFolders() {
  const tree = new Map<string, FolderEntry[]>([
    [HOME, [dir('Documents'), dir('Music')]],
    [DOCUMENTS, []],
    [MUSIC, [dir('ChipGRID')]],
    [CHIPGRID, [file('Aventura.wav'), file('Bosque.chipgrid')]],
  ]);
  const forbidden = new Set<string>();
  const join = (folder: string, name: string) => `${folder.replace(/\/$/, '')}/${name}`;
  const parentOf = (path: string) => (path === '/' ? null : path.slice(0, path.lastIndexOf('/')) || '/');
  const places: Place[] = [
    { kind: 'home', name: 'Inicio', path: HOME },
    { kind: 'documents', name: 'Documentos', path: DOCUMENTS },
    { kind: 'music', name: 'Música', path: MUSIC },
  ];
  const listNow = async (path: string): Promise<FolderListing> => {
    if (forbidden.has(path)) throw new FolderError('permissionDenied', 'el sistema no deja ver esa carpeta');
    const entries = tree.get(path);
    if (!entries) throw new FolderError('notFound', 'la carpeta ya no existe');
    return { path, parent: parentOf(path), entries: [...entries] };
  };
  const port = {
    places: vi.fn(async () => places),
    list: vi.fn(listNow),
    makeDir: vi.fn(async (parent: string, name: string) => {
      const entries = tree.get(parent)!;
      if (entries.some((entry) => entry.name === name)) {
        throw new FolderError('exists', 'ya hay algo con ese nombre en esa carpeta');
      }
      entries.unshift(dir(name));
      const path = join(parent, name);
      tree.set(path, []);
      return path;
    }),
    exists: vi.fn(async (_path: string) => false),
    join,
  } satisfies FolderPort;
  return { port, tree, forbidden, listNow };
}

type Fake = ReturnType<typeof fakeFolders>;
let fake: Fake;

const performSpy = () => vi.fn<SaveRequest['perform']>(async () => {});

/** Una petición con `perform` espía. */
type TestRequest = SaveRequest & { perform: Mock<SaveRequest['perform']> };

function request(over: Partial<TestRequest> = {}): TestRequest {
  return {
    formats: ['song', 'wav', 'mp3'],
    initial: 'wav',
    names: { song: 'Aventura', wav: 'Aventura - Aventura', mp3: 'Aventura - Aventura' },
    audioDisabled: false,
    perform: performSpy(),
    ...over,
  };
}

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const dialog = () => document.querySelector('dialog')!;
const nameField = () => screen.getByRole<HTMLInputElement>('textbox', { name: strings.save.name });
const contents = () => screen.getByRole('listbox', { name: strings.save.contents });
const placesList = () => screen.getByRole('listbox', { name: strings.save.places });
const option = (name: string) => within(contents()).getByRole('option', { name });
const optionNames = () => within(contents()).queryAllByRole('option').map((o) => o.textContent);
/** La carpeta en que está la ventana: la última miga. */
const here = () => document.querySelector('[aria-current="location"]')?.textContent;
const crumbs = () =>
  within(screen.getByRole('navigation', { name: strings.save.path }))
    .getAllByRole('button')
    .map((b) => b.textContent);
const saveButton = () => within(footer()).getByRole('button', { name: strings.save.save });
const footer = () => document.querySelector<HTMLElement>('[data-save-footer]')!;

async function open(over: Partial<TestRequest> = {}, port: FolderPort | null = fake.port) {
  const req = request(over);
  render(<SaveWindow />);
  saveUi.setFolders(port);
  let answer!: Promise<SaveTarget | null>;
  act(() => {
    answer = saveUi.ask(req);
  });
  await flush();
  return { req, answer };
}

function type(input: HTMLElement, text: string) {
  fireEvent.change(input, { target: { value: text } });
}

beforeEach(() => {
  fake = fakeFolders();
  idb.clear();
});
afterEach(() => {
  act(() => useSaveUi.getState().pending?.resolve(null));
  cleanup();
  saveUi.setFolders(null);
});

describe('abrir', () => {
  test('abre con el formato inicial y el nombre propuesto', async () => {
    await open();
    expect(dialog().open).toBe(true);
    expect(screen.getByRole('dialog', { name: strings.save.title })).toBe(dialog());
    const formats = screen.getByRole('radiogroup', { name: strings.save.format });
    expect(within(formats).getByRole('radio', { name: 'WAV' }).getAttribute('aria-checked')).toBe('true');
    expect(nameField().value).toBe('Aventura - Aventura');
    expect(screen.getByText('.wav')).toBeTruthy();
    expect(document.activeElement).toBe(nameField());
  });

  test('cambiar de formato cambia el nombre propuesto y el sufijo', async () => {
    await open();
    fireEvent.click(screen.getByRole('radio', { name: 'Canción' }));
    expect(nameField().value).toBe('Aventura');
    expect(screen.getByText('.chipgrid')).toBeTruthy();
    expect(screen.queryByText('.wav')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'MP3' }));
    expect(nameField().value).toBe('Aventura - Aventura');
    expect(screen.getByText('.mp3')).toBeTruthy();
  });

  test('un nombre escrito a mano se queda al cambiar de formato', async () => {
    await open();
    type(nameField(), 'Mi loop');
    fireEvent.click(screen.getByRole('radio', { name: 'MP3' }));
    expect(nameField().value).toBe('Mi loop');
  });

  test('la frecuencia y su explicación solo con WAV o MP3', async () => {
    await open();
    expect(screen.getByRole('radiogroup', { name: strings.save.rate })).toBeTruthy();
    expect(screen.getByText(strings.save.wavHint)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'MP3' }));
    expect(screen.getByText(strings.save.mp3Hint)).toBeTruthy();
    expect(screen.queryByText(strings.save.wavHint)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Canción' }));
    expect(screen.queryByRole('radiogroup', { name: strings.save.rate })).toBeNull();
    expect(screen.queryByText(strings.save.mp3Hint)).toBeNull();
  });

  test('solo enseña los formatos pedidos', async () => {
    await open({ formats: ['song'], initial: 'song' });
    expect(screen.queryByRole('radiogroup', { name: strings.save.format })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: strings.save.rate })).toBeNull();
    expect(screen.getByText('.chipgrid')).toBeTruthy();
  });

  test('ofrece OGG y desactiva la canción entera si la línea de tiempo está vacía', async () => {
    await open({
      formats: ['song', 'wav', 'mp3', 'ogg'],
      scope: { initial: 'pattern', songAvailable: false, songName: 'Aventura' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'OGG' }));
    expect(screen.getByText('.ogg')).toBeTruthy();
    expect(screen.getByText(strings.save.oggHint)).toBeTruthy();
    expect((screen.getByRole('radio', { name: strings.save.scopes.song }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(strings.save.scopeEmpty)).toBeTruthy();
  });

  test('audioDisabled desactiva Guardar con WAV o MP3 y enseña strings.export.nothing', async () => {
    const { req } = await open({ audioDisabled: true });
    expect(saveButton().getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText(strings.export.nothing)).toBeTruthy();
    fireEvent.click(saveButton());
    fireEvent.keyDown(nameField(), { key: 'Enter' });
    await flush();
    expect(req.perform).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Canción' }));
    expect(saveButton().getAttribute('aria-disabled')).toBeNull();
    expect(screen.queryByText(strings.export.nothing)).toBeNull();
  });
});

describe('carpeta al abrir', () => {
  test('empieza en la última carpeta de su tipo', async () => {
    idb.set(FOLDERS_KEY, { audio: CHIPGRID, song: HOME });
    await open();
    expect(here()).toBe('ChipGRID');
    expect(crumbs()).toEqual(['Inicio', 'Música', 'ChipGRID']);
  });

  test('si no hay, en Documentos para canciones', async () => {
    await open({ initial: 'song' });
    expect(here()).toBe('Documentos');
    expect(crumbs()).toEqual(['Inicio', 'Documentos']);
  });

  test('si no hay, en Música para audio', async () => {
    await open({ initial: 'mp3' });
    expect(here()).toBe('Música');
    expect(optionNames()).toEqual(['ChipGRID']);
  });

  test('si ya no existe, en Inicio', async () => {
    idb.set(FOLDERS_KEY, { audio: '/Volumes/Viejo/Audio' });
    await open();
    expect(here()).toBe('Inicio');
    expect(optionNames()).toEqual(['Documents', 'Music']);
  });

  test('las migas empiezan en Inicio aunque un disco lo contenga', async () => {
    const places = await fake.port.places();
    fake.port.places.mockResolvedValue([...places, { kind: 'volume', name: 'Macintosh HD', path: '/' }]);
    idb.set(FOLDERS_KEY, { audio: CHIPGRID });
    await open();
    expect(crumbs()).toEqual(['Inicio', 'Música', 'ChipGRID']);
  });

  test('fuera de los lugares, las migas empiezan en la raíz', async () => {
    fake.tree.set('/tmp', []);
    idb.set(FOLDERS_KEY, { audio: '/tmp' });
    await open();
    expect(crumbs()).toEqual(['/', 'tmp']);
  });

  test('los lugares son una lista con el de ahora elegido', async () => {
    await open();
    const music = within(placesList()).getByRole('option', { name: 'Música' });
    expect(music.getAttribute('aria-selected')).toBe('true');
    expect(within(placesList()).getByRole('option', { name: 'Inicio' }).getAttribute('aria-selected')).toBe('false');
  });
});

describe('navegar', () => {
  test('Intro en una carpeta entra; Retroceso sube', async () => {
    await open();
    const list = contents();
    list.focus();
    fireEvent.keyDown(list, { key: 'Enter' });
    await flush();
    expect(here()).toBe('ChipGRID');
    expect(fake.port.list).toHaveBeenLastCalledWith(CHIPGRID);
    // El foco sigue en la lista, para seguir con el teclado.
    expect(document.activeElement).toBe(contents());
    fireEvent.keyDown(contents(), { key: 'Backspace' });
    await flush();
    expect(here()).toBe('Música');
  });

  test('Cmd+↑ también sube, y el botón de subir', async () => {
    await open();
    fireEvent.keyDown(contents(), { key: 'ArrowUp', metaKey: true });
    await flush();
    expect(here()).toBe('Inicio');
    fireEvent.click(screen.getByRole('button', { name: strings.save.up }));
    await flush();
    expect(fake.port.list).toHaveBeenLastCalledWith('/Users');
  });

  test('las flechas mueven la opción activa', async () => {
    idb.set(FOLDERS_KEY, { audio: HOME });
    await open();
    const list = contents();
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    const active = document.getElementById(list.getAttribute('aria-activedescendant')!);
    expect(active?.textContent).toBe('Music');
    fireEvent.keyDown(list, { key: 'Enter' });
    await flush();
    expect(here()).toBe('Música');
  });

  test('pulsar una carpeta entra; las migas llevan a la de arriba', async () => {
    await open();
    fireEvent.click(option('ChipGRID'));
    await flush();
    expect(here()).toBe('ChipGRID');
    fireEvent.click(screen.getByRole('button', { name: 'Inicio' }));
    await flush();
    expect(here()).toBe('Inicio');
  });

  test('la opción activa de los lugares sigue a la carpeta de ahora', async () => {
    await open({ initial: 'song' });
    expect(here()).toBe('Documentos');
    const activeName = () =>
      document.getElementById(placesList().getAttribute('aria-activedescendant')!)?.textContent;
    expect(activeName()).toBe('Documentos');
    fireEvent.click(screen.getByRole('button', { name: strings.save.up }));
    await flush();
    expect(activeName()).toBe('Inicio');
    fireEvent.click(option('Music'));
    await flush();
    expect(here()).toBe('Música');
    expect(activeName()).toBe('Música');
    // Intro en los lugares va a la carpeta marcada, no a una vieja.
    fireEvent.keyDown(placesList(), { key: 'Enter' });
    await flush();
    expect(here()).toBe('Música');
  });

  test('un lugar lleva a su carpeta', async () => {
    await open();
    fireEvent.click(within(placesList()).getByRole('option', { name: 'Documentos' }));
    await flush();
    expect(here()).toBe('Documentos');
    expect(screen.getByText(strings.save.empty)).toBeTruthy();
  });

  test('los archivos salen atenuados; al pulsar uno del mismo formato su nombre pasa al campo', async () => {
    idb.set(FOLDERS_KEY, { audio: CHIPGRID });
    await open();
    expect(option('Aventura.wav').getAttribute('aria-disabled')).toBe('true');
    expect(option('Bosque.chipgrid').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(option('Bosque.chipgrid'));
    expect(nameField().value).toBe('Aventura - Aventura');
    fireEvent.click(option('Aventura.wav'));
    expect(nameField().value).toBe('Aventura');
    expect(here()).toBe('ChipGRID');
  });

  test('una lista que llega tarde no pisa a la actual', async () => {
    await open();
    const waiting = new Map<string, () => void>();
    fake.port.list.mockImplementation(
      (path: string) =>
        new Promise<FolderListing>((resolve, reject) => {
          waiting.set(path, () => fake.listNow(path).then(resolve, reject));
        }),
    );
    fireEvent.click(within(placesList()).getByRole('option', { name: 'Documentos' }));
    fireEvent.click(within(placesList()).getByRole('option', { name: 'Inicio' }));
    expect(screen.getByText(strings.save.loading)).toBeTruthy();
    waiting.get(HOME)!();
    await flush();
    waiting.get(DOCUMENTS)!();
    await flush();
    expect(here()).toBe('Inicio');
    expect(optionNames()).toEqual(['Documents', 'Music']);
    expect(screen.queryByText(strings.save.empty)).toBeNull();
  });

  test('una carpeta sin permiso enseña strings.save.noPermission', async () => {
    fake.forbidden.add(DOCUMENTS);
    await open();
    fireEvent.click(within(placesList()).getByRole('option', { name: 'Documentos' }));
    await flush();
    expect(screen.getByText(strings.save.noPermission)).toBeTruthy();
    expect(screen.queryByRole('listbox', { name: strings.save.contents })).toBeNull();
  });

  test('las carpetas van primero y los ocultos no salen', async () => {
    fake.tree.set(MUSIC, [file('b.wav'), dir('Zeta'), file('.DS_Store'), dir('.oculta'), dir('Álbum'), file('A.wav')]);
    await open();
    expect(optionNames()).toEqual(['Álbum', 'Zeta', 'A.wav', 'b.wav']);
  });
});

describe('nueva carpeta', () => {
  test('crea y entra', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: strings.save.newFolder }));
    const input = screen.getByRole('textbox', { name: strings.save.newFolderName });
    expect(document.activeElement).toBe(input);
    type(input, 'Bandas sonoras');
    fireEvent.keyDown(input, { key: 'Enter' });
    await flush();
    expect(fake.port.makeDir).toHaveBeenCalledWith(MUSIC, 'Bandas sonoras');
    expect(here()).toBe('Bandas sonoras');
    expect(screen.queryByRole('textbox', { name: strings.save.newFolderName })).toBeNull();
  });

  test('si ya existe, el error sale en la ventana', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: strings.save.newFolder }));
    const input = screen.getByRole('textbox', { name: strings.save.newFolderName });
    type(input, 'ChipGRID');
    fireEvent.keyDown(input, { key: 'Enter' });
    await flush();
    expect(screen.getByRole('alert').textContent).toContain('ya hay algo con ese nombre en esa carpeta');
    expect(dialog().open).toBe(true);
    expect(here()).toBe('Música');
    expect(screen.getByRole('textbox', { name: strings.save.newFolderName })).toBeTruthy();
  });

  test('Escape en el nombre deja de crearla sin cerrar la ventana', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: strings.save.newFolder }));
    const input = screen.getByRole('textbox', { name: strings.save.newFolderName });
    const event = fireEvent.keyDown(input, { key: 'Escape' });
    expect(event).toBe(false);
    expect(screen.queryByRole('textbox', { name: strings.save.newFolderName })).toBeNull();
    expect(dialog().open).toBe(true);
  });
});

describe('guardar', () => {
  async function openInChipGRID(over: Partial<TestRequest> = {}) {
    idb.set(FOLDERS_KEY, { audio: CHIPGRID });
    const opened = await open(over);
    type(nameField(), 'Aventura');
    return opened;
  }

  test('Guardar llama a perform con el destino; al resolver, se cierra y se recuerda la carpeta', async () => {
    const { req, answer } = await openInChipGRID();
    fireEvent.click(saveButton());
    await flush();
    const target: SaveTarget = { format: 'wav', fileName: 'Aventura.wav', path: `${CHIPGRID}/Aventura.wav`, sampleRate: 44100 };
    expect(req.perform).toHaveBeenCalledWith(target, expect.any(Function), expect.any(AbortSignal));
    expect(await answer).toEqual(target);
    expect(dialog().open).toBe(false);
    await flush();
    expect(idb.get(FOLDERS_KEY)).toEqual({ audio: CHIPGRID });
  });

  test('la frecuencia elegida va en el destino', async () => {
    const { req } = await openInChipGRID();
    fireEvent.click(screen.getByRole('radio', { name: strings.export.rates[48000] }));
    fireEvent.keyDown(nameField(), { key: 'Enter' });
    await flush();
    expect(req.perform.mock.calls[0]![0].sampleRate).toBe(48000);
  });

  test('Intro en Nombre guarda; la extensión escrita no se repite', async () => {
    const { req } = await openInChipGRID();
    type(nameField(), 'Aventura.wav');
    fireEvent.keyDown(nameField(), { key: 'Enter' });
    await flush();
    expect(req.perform.mock.calls[0]![0].fileName).toBe('Aventura.wav');
  });

  test('si existe, pregunta antes de reemplazar', async () => {
    const { req, answer } = await openInChipGRID();
    fake.port.exists.mockResolvedValue(true);
    fireEvent.click(saveButton());
    await flush();
    expect(fake.port.exists).toHaveBeenCalledWith(`${CHIPGRID}/Aventura.wav`);
    expect(screen.getByText(strings.save.replace('Aventura.wav', 'ChipGRID'))).toBeTruthy();
    fireEvent.click(within(footer()).getByRole('button', { name: strings.save.cancel }));
    await flush();
    expect(req.perform).not.toHaveBeenCalled();
    expect(dialog().open).toBe(true);
    expect(screen.queryByText(strings.save.replace('Aventura.wav', 'ChipGRID'))).toBeNull();

    fireEvent.click(saveButton());
    await flush();
    fireEvent.click(screen.getByRole('button', { name: strings.save.replaceButton }));
    await flush();
    expect(req.perform).toHaveBeenCalledTimes(1);
    expect((await answer)?.fileName).toBe('Aventura.wav');
  });

  test('dos pulsaciones seguidas guardan una vez', async () => {
    const perform = vi.fn<SaveRequest['perform']>(() => new Promise<void>(() => {}));
    await openInChipGRID({ perform });
    fireEvent.click(saveButton());
    fireEvent.keyDown(nameField(), { key: 'Enter' });
    await flush();
    expect(fake.port.exists).toHaveBeenCalledTimes(1);
    expect(perform).toHaveBeenCalledTimes(1);
  });

  test('pregunta al sistema de archivos, no a la lista', async () => {
    // «Aventura.wav» está en la lista, pero el sistema dice que no existe: no se pregunta.
    const { req } = await openInChipGRID();
    fireEvent.click(saveButton());
    await flush();
    expect(screen.queryByText(strings.save.replace('Aventura.wav', 'ChipGRID'))).toBeNull();
    expect(req.perform).toHaveBeenCalledTimes(1);
  });

  test('el progreso se ve en la barra mientras perform avisa', async () => {
    let progress!: (fraction: number) => void;
    const perform = vi.fn<SaveRequest['perform']>((_target, onProgress) => {
      progress = onProgress;
      return new Promise<void>(() => {});
    });
    await openInChipGRID({ perform });
    expect(screen.queryByRole('progressbar')).toBeNull();
    fireEvent.click(saveButton());
    await flush();
    act(() => progress(0.5));
    const bar = screen.getByRole('progressbar', { name: strings.save.progress });
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(saveButton().getAttribute('aria-disabled')).toBe('true');
  });

  test('sin barra al guardar la canción', async () => {
    const perform = vi.fn<SaveRequest['perform']>(() => new Promise<void>(() => {}));
    await open({ initial: 'song', perform });
    fireEvent.click(saveButton());
    await flush();
    expect(perform).toHaveBeenCalled();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  test('si perform falla, el mensaje sale dentro y la ventana sigue abierta con el nombre', async () => {
    const perform = vi.fn<SaveRequest['perform']>(async () => {
      throw new Error('No se pudo guardar: el disco está lleno.');
    });
    await openInChipGRID({ perform });
    fireEvent.click(saveButton());
    await flush();
    expect(screen.getByRole('alert').textContent).toBe('No se pudo guardar: el disco está lleno.');
    expect(dialog().open).toBe(true);
    expect(nameField().value).toBe('Aventura');
    expect(saveButton().getAttribute('aria-disabled')).toBeNull();
  });

  test('si la carpeta desapareció, el error del sistema sale dentro', async () => {
    const { req } = await openInChipGRID();
    fake.port.exists.mockRejectedValue(new FolderError('notFound', 'la carpeta ya no existe'));
    fireEvent.click(saveButton());
    await flush();
    expect(screen.getByRole('alert').textContent).toContain('la carpeta ya no existe');
    expect(req.perform).not.toHaveBeenCalled();
    expect(nameField().value).toBe('Aventura');
  });

  test.each([
    ['Cancelar', () => fireEvent.click(within(footer()).getByRole('button', { name: strings.save.cancel }))],
    [
      'Escape',
      () => {
        const event = new Event('cancel', { cancelable: true });
        act(() => void dialog().dispatchEvent(event));
        expect(event.defaultPrevented).toBe(true);
      },
    ],
  ])('%s durante perform aborta la señal y ask devuelve null', async (_name, cancel) => {
    let signal!: AbortSignal;
    const perform = vi.fn<SaveRequest['perform']>((_target, _progress, given) => {
      signal = given;
      return new Promise<void>(() => {});
    });
    const { answer } = await openInChipGRID({ perform });
    fireEvent.click(saveButton());
    await flush();
    expect(signal.aborted).toBe(false);
    cancel();
    expect(signal.aborted).toBe(true);
    expect(await answer).toBeNull();
    expect(dialog().open).toBe(false);
  });

  test('una petición nueva aborta la que estaba guardando', async () => {
    let signal!: AbortSignal;
    const perform = vi.fn<SaveRequest['perform']>((_target, _progress, given) => {
      signal = given;
      return new Promise<void>(() => {});
    });
    const { answer } = await openInChipGRID({ perform });
    fireEvent.click(saveButton());
    await flush();
    act(() => void saveUi.ask(request({ initial: 'song' })));
    expect(signal.aborted).toBe(true);
    expect(await answer).toBeNull();
    await flush();
    expect(dialog().open).toBe(true);
    expect(nameField().value).toBe('Aventura');
    expect(screen.getByText('.chipgrid')).toBeTruthy();
  });

  test.each<[SaveFormat, string]>([
    ['song', 'Aventura.chipgrid'],
    ['pack', 'Aventura.chipgridpack'],
  ])('%s: guarda con su extensión en su carpeta', async (format, fileName) => {
    const { req } = await open({ formats: [format], initial: format, names: { [format]: 'Aventura' } });
    fireEvent.click(saveButton());
    await flush();
    expect(req.perform.mock.calls[0]![0]).toMatchObject({ format, fileName, path: `${DOCUMENTS}/${fileName}` });
    await flush();
    expect(idb.get(FOLDERS_KEY)).toEqual({ [format]: DOCUMENTS });
  });
});

describe('web', () => {
  test('sin FolderPort: no hay lugares ni lista; dice strings.save.web; path es null', async () => {
    const { req, answer } = await open({}, null);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.queryByRole('button', { name: strings.save.newFolder })).toBeNull();
    expect(screen.getByText(strings.save.web)).toBeTruthy();
    fireEvent.click(saveButton());
    await flush();
    const target = req.perform.mock.calls[0]![0];
    expect(target.path).toBeNull();
    expect(target.fileName).toBe('Aventura - Aventura.wav');
    expect(await answer).toEqual(target);
  });
});

describe('accesibilidad', () => {
  test('roles y nombres', async () => {
    await open();
    expect(screen.getByRole('dialog', { name: strings.save.title })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: strings.save.format })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: strings.save.rate })).toBeTruthy();
    expect(screen.getByRole('listbox', { name: strings.save.places })).toBeTruthy();
    expect(screen.getByRole('listbox', { name: strings.save.contents })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: strings.save.path })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: strings.save.name })).toBeTruthy();
    // Cada opción activa existe: aria-activedescendant no apunta al vacío.
    for (const list of screen.getAllByRole('listbox')) {
      const active = list.getAttribute('aria-activedescendant');
      expect(active && document.getElementById(active)).toBeTruthy();
    }
  });

  test('el orden del tabulador sigue el diseño', async () => {
    await open();
    const order = [...dialog().querySelectorAll<HTMLElement>('input, button, [tabindex]')]
      .filter((element) => element.tabIndex >= 0)
      .map(
        (element) =>
          element.getAttribute('aria-label') ||
          (element.id && document.querySelector(`label[for="${element.id}"]`)?.textContent) ||
          element.textContent,
      );
    expect(order).toEqual([
      strings.save.name,
      'WAV',
      strings.export.rates[44100],
      strings.save.places,
      strings.save.up,
      'Inicio',
      'Música',
      strings.save.contents,
      strings.save.newFolder,
      strings.save.cancel,
      strings.save.save,
    ]);
  });
});
