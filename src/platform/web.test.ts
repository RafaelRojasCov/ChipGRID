// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createWebHost } from './web';

afterEach(() => vi.restoreAllMocks());

function fakeHandle(name: string, text = '') {
  const writes: string[] = [];
  const writable = {
    write: vi.fn(async (data: string) => void writes.push(data)),
    close: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
  };
  return {
    name,
    writes,
    writable,
    getFile: async () => new File([text], name),
    createWritable: async () => writable,
  };
}

const abort = () => new DOMException('cancelado', 'AbortError');

test('el navegador no tiene carpetas: la ventana de guardado descarga', () => {
  expect(createWebHost(window).folders).toBeNull();
});

/** Las descargas que se piden: nombre, tipo y contenido. */
function captureDownloads() {
  const blobs: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => (blobs.push(blob as Blob), 'blob:x'));
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const names: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
  return { blobs, names };
}

describe('con File System Access', () => {
  test('abre con el selector y devuelve el handle', async () => {
    const handle = fakeHandle('a.chipgrid', '{"x":1}');
    const win = Object.assign(window, { showOpenFilePicker: vi.fn(async () => [handle]) });
    const opened = await createWebHost(win).files.open();
    expect(opened).toEqual({ name: 'a.chipgrid', text: '{"x":1}', handle });
  });

  test('para un paquete de sonidos, el selector ofrece archivos .chipgridpack', async () => {
    const handle = fakeHandle('extra.chipgridpack', '{}');
    const picker = vi.fn(async () => [handle]);
    const win = Object.assign(window, { showOpenFilePicker: picker });
    expect(await createWebHost(win).files.open('pack')).toMatchObject({ name: 'extra.chipgridpack', text: '{}' });
    expect(picker).toHaveBeenCalledWith({
      multiple: false,
      types: [{ description: 'Paquete de sonidos de ChipGRID', accept: { 'application/json': ['.chipgridpack', '.pulso8pack'] } }],
    });
    await createWebHost(win).files.open();
    expect(picker).toHaveBeenLastCalledWith({
      multiple: false,
      types: [{ description: 'Canción de ChipGRID', accept: { 'application/json': ['.chipgrid', '.pulso8'] } }],
    });
  });

  test('AbortError al abrir es cancelar', async () => {
    const win = Object.assign(window, {
      showOpenFilePicker: vi.fn(async () => {
        throw abort();
      }),
    });
    expect(await createWebHost(win).files.open()).toBeNull();
  });

  test('otro error al abrir se propaga', async () => {
    const win = Object.assign(window, {
      showOpenFilePicker: vi.fn(async () => {
        throw new Error('sin permiso');
      }),
    });
    await expect(createWebHost(win).files.open()).rejects.toThrow('sin permiso');
  });

  test('una canción abierta con el selector se vuelve a escribir en su archivo', async () => {
    const handle = fakeHandle('b.chipgrid');
    const downloads = captureDownloads();
    await createWebHost(window).files.save('texto', 'x.chipgrid', handle);
    expect(handle.writes).toEqual(['texto']);
    expect(handle.writable.close).toHaveBeenCalled();
    expect(downloads.names).toEqual([]);
  });

  test('si falla al escribir, aborta la escritura y propaga el error', async () => {
    const handle = fakeHandle('b.chipgrid');
    handle.writable.write.mockRejectedValue(new Error('disco lleno'));
    await expect(createWebHost(window).files.save('t', 'x.chipgrid', handle)).rejects.toThrow('disco lleno');
    expect(handle.writable.abort).toHaveBeenCalled();
    expect(handle.writable.close).not.toHaveBeenCalled();
  });

  test('guardar ya no abre el selector de guardar del navegador', async () => {
    const picker = vi.fn();
    const win = Object.assign(window, { showSaveFilePicker: picker });
    const downloads = captureDownloads();
    const target = { format: 'song', fileName: 'Bosque.chipgrid', path: null, sampleRate: 44100 } as const;
    await createWebHost(win).files.writeTarget(target, new Uint8Array([123, 125]), 'application/json');
    expect(picker).not.toHaveBeenCalled();
    expect(downloads.names).toEqual(['Bosque.chipgrid']);
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker;
  });
});

describe('sin File System Access', () => {
  const plain = () => {
    const win = window as unknown as Record<string, unknown>;
    delete win.showOpenFilePicker;
    return window;
  };

  test('abrir: lee el archivo elegido en un campo de archivo', async () => {
    const win = plain();
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', { value: [new File(['{"a":2}'], 'c.chipgrid')] });
      this.dispatchEvent(new Event('change'));
    });
    const opened = await createWebHost(win).files.open();
    expect(click).toHaveBeenCalled();
    expect(opened).toMatchObject({ name: 'c.chipgrid', text: '{"a":2}' });
    expect(opened!.handle).not.toBeNull();
  });

  test('abrir un paquete: el campo de archivo acepta .chipgridpack', async () => {
    const win = plain();
    let accept = '';
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      accept = this.accept;
      Object.defineProperty(this, 'files', { value: [new File(['{}'], 'extra.chipgridpack')] });
      this.dispatchEvent(new Event('change'));
    });
    expect(await createWebHost(win).files.open('pack')).toMatchObject({ name: 'extra.chipgridpack', text: '{}' });
    expect(accept).toBe('.chipgridpack,.pulso8pack');
  });

  test('abrir: detecta que se canceló', async () => {
    const win = plain();
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      this.dispatchEvent(new Event('cancel'));
    });
    expect(await createWebHost(win).files.open()).toBeNull();
  });

  test('writeTarget descarga con el nombre elegido y devuelve una señal con la que Guardar descarga otra vez', async () => {
    const win = plain();
    const downloads = captureDownloads();
    const target = { format: 'song', fileName: 'Bosque.chipgrid', path: null, sampleRate: 44100 } as const;
    const token = await createWebHost(win).files.writeTarget(target, new TextEncoder().encode('t'), 'application/json');
    expect(downloads.names).toEqual(['Bosque.chipgrid']);
    expect(downloads.blobs[0]!.type).toBe('application/json');
    expect(token).not.toBeNull();
    expect(token).not.toBeUndefined();
    // Cmd+S con esa señal descarga otra vez, sin ventana, con el nombre de la canción.
    await createWebHost(win).files.save('t2', 'Bosque!.chipgrid', token);
    expect(downloads.names).toEqual(['Bosque.chipgrid', 'Bosque!.chipgrid']);
    expect(await downloads.blobs[1]!.text()).toBe('t2');
  });

  test('una canción abierta con el campo de archivo se descarga al guardarla', async () => {
    const win = plain();
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', { value: [new File(['{}'], 'c.chipgrid')] });
      this.dispatchEvent(new Event('change'));
    });
    const opened = await createWebHost(win).files.open();
    const downloads = captureDownloads();
    await createWebHost(win).files.save('t', 'c.chipgrid', opened!.handle);
    expect(downloads.names).toEqual(['c.chipgrid']);
  });
});

describe('beforeunload', () => {
  test('pregunta solo con cambios', () => {
    let dirty = false;
    const detach = createWebHost(window).attach({
      isDirty: () => dirty,
      requestClose: async () => true,
      beforeClose: async () => {},
      openRequested: () => {},
      openFailed: () => {},
    });
    const event = () => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e;
    };
    expect(event().defaultPrevented).toBe(false);
    dirty = true;
    expect(event().defaultPrevented).toBe(true);
    detach();
    expect(event().defaultPrevented).toBe(false);
  });
});

describe('writeTarget: audio', () => {
  test.each([
    ['wav', 'audio/wav'],
    ['mp3', 'audio/mpeg'],
  ] as const)('descarga el %s con su tipo y el nombre elegido', async (format, mime) => {
    const downloads = captureDownloads();
    const bytes = new Uint8Array([82, 73, 70, 70]);
    const target = { format, fileName: `Bosque - Patrón.${format}`, path: null, sampleRate: 48000 } as const;
    await createWebHost(window).files.writeTarget(target, bytes, mime);
    expect(downloads.names).toEqual([`Bosque - Patrón.${format}`]);
    expect(downloads.blobs[0]!.type).toBe(mime);
    expect(new Uint8Array(await downloads.blobs[0]!.arrayBuffer())).toEqual(bytes);
  });
});

describe('openBinary: audio', () => {
  /** Simula elegir `file` en el campo de archivo y guarda lo que aceptaba. */
  function pick(file: File | null) {
    const seen = { accept: '' };
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      seen.accept = this.accept;
      if (!file) {
        this.dispatchEvent(new Event('cancel'));
        return;
      }
      Object.defineProperty(this, 'files', { value: [file] });
      this.dispatchEvent(new Event('change'));
    });
    return seen;
  }

  test('usa un campo de archivo que acepta audio y DPCM, y devuelve los bytes', async () => {
    const seen = pick(new File([new Uint8Array([82, 73, 70, 70, 0, 255])], 'golpe.wav'));
    // Aunque haya File System Access: el campo de archivo vale en todos los navegadores.
    const picker = vi.fn();
    const win = Object.assign(window, { showOpenFilePicker: picker });
    const opened = await createWebHost(win).files.openBinary('audio');
    expect(opened).toEqual({ name: 'golpe.wav', bytes: new Uint8Array([82, 73, 70, 70, 0, 255]) });
    expect(seen.accept).toBe('.wav,.mp3,.ogg,.flac,.m4a,.aac,.dmc');
    expect(picker).not.toHaveBeenCalled();
  });

  test('un .dmc llega tal cual', async () => {
    pick(new File([new Uint8Array([0xff, 0x00, 0x55])], 'bombo.dmc'));
    expect(await createWebHost(window).files.openBinary('audio')).toEqual({
      name: 'bombo.dmc',
      bytes: new Uint8Array([0xff, 0x00, 0x55]),
    });
  });

  test('cancelar da null', async () => {
    pick(null);
    expect(await createWebHost(window).files.openBinary('audio')).toBeNull();
  });
});
