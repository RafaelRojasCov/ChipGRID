import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));

const { createTauriFolders } = await import('./tauriFolders');
const { FolderError } = await import('./folders');
const { strings } = await import('../i18n');

beforeEach(() => vi.clearAllMocks());

describe('carpetas de escritorio', () => {
  test('list pide list_dir y devuelve la lista tal cual', async () => {
    const listing = { path: '/a', parent: '/', entries: [{ name: 'x', kind: 'dir' }] };
    mocks.invoke.mockResolvedValue(listing);
    expect(await createTauriFolders().list('/a')).toBe(listing);
    expect(mocks.invoke).toHaveBeenCalledWith('list_dir', { path: '/a' });
  });

  test('un SaveError se vuelve FolderError con su kind y el texto en español', async () => {
    mocks.invoke.mockRejectedValue({ kind: 'permissionDenied', message: '' });
    const error = await createTauriFolders().list('/a').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FolderError);
    expect((error as InstanceType<typeof FolderError>).kind).toBe('permissionDenied');
    expect((error as Error).message).toBe(strings.file.writeErrors.permissionDenied);
  });

  test('un kind desconocido es other', async () => {
    mocks.invoke.mockRejectedValue({ kind: 'raro', message: 'algo' });
    const error = await createTauriFolders().makeDir('/a', 'b').catch((e: unknown) => e);
    expect((error as InstanceType<typeof FolderError>).kind).toBe('other');
  });

  test('places y makeDir piden sus comandos', async () => {
    mocks.invoke.mockResolvedValueOnce([{ kind: 'home', name: 'Inicio', path: '/h' }]).mockResolvedValueOnce('/a/b');
    const folders = createTauriFolders();
    expect(await folders.places()).toEqual([{ kind: 'home', name: 'Inicio', path: '/h' }]);
    expect(await folders.makeDir('/a', 'b')).toBe('/a/b');
    expect(mocks.invoke).toHaveBeenCalledWith('places');
    expect(mocks.invoke).toHaveBeenCalledWith('make_dir', { parent: '/a', name: 'b' });
  });

  test('join usa el separador de la ruta', () => {
    const { join } = createTauriFolders();
    expect(join('/a/b', 'c.wav')).toBe('/a/b/c.wav');
    expect(join('C:\\x', 'c.wav')).toBe('C:\\x\\c.wav');
    expect(join('/', 'c.wav')).toBe('/c.wav');
    expect(join('C:\\', 'c.wav')).toBe('C:\\c.wav');
  });

  test('exists pide file_exists', async () => {
    mocks.invoke.mockResolvedValue(true);
    expect(await createTauriFolders().exists('/a/Aventura.wav')).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith('file_exists', { path: '/a/Aventura.wav' });
  });
});
