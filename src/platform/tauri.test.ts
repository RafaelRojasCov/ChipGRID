import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const state = {
    closeHandler: null as null | ((event: { preventDefault(): void }) => Promise<void>),
    listener: null as null | ((event: { payload: string }) => void),
    dragDrop: null as null | ((event: { payload: unknown }) => void),
    ready: null as string | null,
  };
  return {
    state,
    destroy: vi.fn(async () => {}),
    open: vi.fn(),
    readTextFile: vi.fn(),
    readFile: vi.fn(),
    invoke: vi.fn(async (command: string, ..._args: unknown[]): Promise<unknown> =>
      command === 'frontend_ready' ? state.ready : undefined,
    ),
  };
});

vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (_name: string, handler: (event: { payload: string }) => void) => {
    mocks.state.listener = handler;
    return () => {};
  },
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    destroy: mocks.destroy,
    onCloseRequested: async (handler: never) => {
      mocks.state.closeHandler = handler;
      return () => {};
    },
    onDragDropEvent: async (handler: never) => {
      mocks.state.dragDrop = handler;
      return () => {};
    },
  }),
}));
// Sin `save`: guardar ya no pasa por el diálogo nativo (solo abrir).
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: mocks.open }));
vi.mock('@tauri-apps/plugin-fs', () => ({ readTextFile: mocks.readTextFile, readFile: mocks.readFile }));

const { createTauriHost } = await import('./tauri');
const { FolderError } = await import('./folders');
const { strings } = await import('../i18n');

/** Lo que se pidió guardar con `save_file`: la ruta y el texto. */
function saved(call = 0): { path: string; text: string } {
  const calls = mocks.invoke.mock.calls.filter(([command]) => command === 'save_file');
  const [, bytes, options] = calls[call]! as unknown as [string, Uint8Array, { headers: { path: string } }];
  return { path: decodeURIComponent(options.headers.path), text: new TextDecoder().decode(bytes) };
}
const saveCalls = () => mocks.invoke.mock.calls.filter(([command]) => command === 'save_file');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.ready = null;
});

describe('archivos', () => {
  test('el escritorio tiene carpetas para la ventana de guardado', () => {
    expect(createTauriHost().folders).not.toBeNull();
  });

  test('abrir lee la ruta elegida y la usa de handle', async () => {
    mocks.open.mockResolvedValue('/música/Bosque.chipgrid');
    mocks.readTextFile.mockResolvedValue('{}');
    const opened = await createTauriHost().files.open();
    expect(opened).toEqual({ name: 'Bosque.chipgrid', text: '{}', handle: '/música/Bosque.chipgrid' });
    expect(mocks.open).toHaveBeenCalledWith(expect.objectContaining({ multiple: false, directory: false }));
  });

  test('abrir un paquete filtra por .chipgridpack', async () => {
    mocks.open.mockResolvedValue('/x/extra.chipgridpack');
    mocks.readTextFile.mockResolvedValue('{}');
    expect(await createTauriHost().files.open('pack')).toEqual({ name: 'extra.chipgridpack', text: '{}', handle: '/x/extra.chipgridpack' });
    expect(mocks.open).toHaveBeenCalledWith(
      expect.objectContaining({ filters: [{ name: 'Paquete de sonidos de ChipGRID', extensions: ['chipgridpack', 'pulso8pack'] }] }),
    );
  });

  test('abrir con cancelar da null', async () => {
    mocks.open.mockResolvedValue(null);
    expect(await createTauriHost().files.open()).toBeNull();
  });

  test('guardar con una ruta conocida escribe ahí sin preguntar', async () => {
    await createTauriHost().files.save('texto', 'a.chipgrid', '/x/a.chipgrid');
    expect(saved()).toEqual({ path: '/x/a.chipgrid', text: 'texto' });
  });

  test('guardar sin ruta no escribe nada', async () => {
    await expect(createTauriHost().files.save('texto', 'a.chipgrid', null)).rejects.toBeInstanceOf(FolderError);
    expect(saveCalls()).toHaveLength(0);
  });

  test('writeTarget escribe los bytes en la ruta elegida en la ventana y la devuelve', async () => {
    const bytes = new Uint8Array([0xff, 0xfb, 0x90]);
    const target = { format: 'mp3', fileName: 'Aventura.mp3', path: 'C:\\música\\Aventura.mp3', sampleRate: 44100 } as const;
    expect(await createTauriHost().files.writeTarget(target, bytes, 'audio/mpeg')).toBe(target.path);
    const [, sent, options] = saveCalls()[0]! as unknown as [string, Uint8Array, { headers: { path: string } }];
    expect(sent).toEqual(bytes);
    expect(decodeURIComponent(options.headers.path)).toBe(target.path);
  });

  test('un fallo de writeTarget es un FolderError con su kind, para la ventana', async () => {
    mocks.invoke.mockRejectedValueOnce({ kind: 'notFound', message: 'No such file or directory (os error 2)' });
    const target = { format: 'wav', fileName: 'a.wav', path: '/x/a.wav', sampleRate: 44100 } as const;
    const error = await createTauriHost().files.writeTarget(target, new Uint8Array(1), 'audio/wav').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FolderError);
    expect((error as InstanceType<typeof FolderError>).kind).toBe('notFound');
    expect((error as Error).message).toBe(strings.file.writeErrors.notFound);
  });

  test('guarda con save_file, que escribe aparte y cambia el archivo de una vez', async () => {
    await createTauriHost().files.save('ñandú ♪', 'a.chipgrid', '/x/canción con espacios.chipgrid');
    const [command, bytes, options] = saveCalls()[0]! as unknown as [string, unknown, { headers: Record<string, string> }];
    expect(command).toBe('save_file');
    expect(bytes).toBeInstanceOf(Uint8Array);
    // La ruta va codificada: una cabecera no admite cualquier carácter.
    expect(options.headers.path).toBe(encodeURIComponent('/x/canción con espacios.chipgrid'));
    expect(saved().text).toBe('ñandú ♪');
  });

  test.each([
    ['storageFull', strings.file.writeErrors.storageFull],
    ['permissionDenied', strings.file.writeErrors.permissionDenied],
    ['notFound', strings.file.writeErrors.notFound],
    ['readOnly', strings.file.writeErrors.readOnly],
    ['notAllowed', strings.file.writeErrors.notAllowed],
  ])('un fallo %s llega en español', async (kind, text) => {
    mocks.invoke.mockRejectedValueOnce({ kind, message: 'No space left on device (os error 28)' });
    await expect(createTauriHost().files.save('t', 'a.chipgrid', '/x')).rejects.toThrow(text);
  });

  test('un fallo desconocido del sistema lleva delante una explicación en español', async () => {
    mocks.invoke.mockRejectedValueOnce({ kind: 'other', message: 'Input/output error (os error 5)' });
    await expect(createTauriHost().files.save('t', 'a.chipgrid', '/x')).rejects.toThrow(
      strings.file.systemError('Input/output error (os error 5)'),
    );
    mocks.invoke.mockRejectedValueOnce('forbidden path');
    const target = { format: 'wav', fileName: 'a.wav', path: '/x/a.wav', sampleRate: 44100 } as const;
    await expect(createTauriHost().files.writeTarget(target, new Uint8Array(1), 'audio/wav')).rejects.toThrow(
      strings.file.systemError('forbidden path'),
    );
  });

  test('un fallo al leer también llega con la explicación en español', async () => {
    mocks.open.mockResolvedValue('/x/a.chipgrid');
    mocks.readTextFile.mockRejectedValueOnce('forbidden path');
    await expect(createTauriHost().files.open()).rejects.toThrow(strings.file.systemError('forbidden path'));
  });

});

describe('openBinary: audio', () => {
  test('filtra por los formatos de audio y el DPCM, y lee los bytes de la ruta elegida', async () => {
    mocks.open.mockResolvedValue('/música/golpe.WAV');
    mocks.readFile.mockResolvedValue(new Uint8Array([82, 73, 70, 70]));
    expect(await createTauriHost().files.openBinary('audio')).toEqual({
      name: 'golpe.WAV',
      bytes: new Uint8Array([82, 73, 70, 70]),
    });
    expect(mocks.open).toHaveBeenCalledWith({
      multiple: false,
      directory: false,
      filters: [
        { name: strings.sampleImport.pickerDescription, extensions: ['wav', 'mp3', 'ogg', 'flac', 'm4a', 'aac', 'dmc'] },
      ],
    });
    expect(mocks.readFile).toHaveBeenCalledWith('/música/golpe.WAV');
  });

  test('un .dmc llega tal cual', async () => {
    mocks.open.mockResolvedValue('C:\\samples\\bombo.dmc');
    mocks.readFile.mockResolvedValue(new Uint8Array([0xff, 0x00]));
    expect(await createTauriHost().files.openBinary('audio')).toEqual({ name: 'bombo.dmc', bytes: new Uint8Array([0xff, 0x00]) });
  });

  test('cancelar da null y no lee nada', async () => {
    mocks.open.mockResolvedValue(null);
    expect(await createTauriHost().files.openBinary('audio')).toBeNull();
    expect(mocks.readFile).not.toHaveBeenCalled();
  });

  test('un fallo al leer llega en español', async () => {
    mocks.open.mockResolvedValue('/x/a.mp3');
    mocks.readFile.mockRejectedValueOnce('forbidden path');
    await expect(createTauriHost().files.openBinary('audio')).rejects.toThrow(strings.file.systemError('forbidden path'));
  });
});

function attach(overrides: Partial<Parameters<ReturnType<typeof createTauriHost>['attach']>[0]> = {}) {
  const hooks = {
    isDirty: () => true,
    requestClose: vi.fn(async () => true),
    beforeClose: vi.fn(async () => {}),
    openRequested: vi.fn(),
    openFailed: vi.fn(),
    ...overrides,
  };
  createTauriHost().attach(hooks);
  return hooks;
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('cerrar la ventana', () => {
  const close = async () => {
    const event = { preventDefault: vi.fn() };
    await mocks.state.closeHandler!(event);
    return event;
  };

  test('sin cambios también espera al guardado de salida antes de cerrar', async () => {
    const order: string[] = [];
    const hooks = attach({
      beforeClose: async () => void order.push('flush'),
    });
    mocks.destroy.mockImplementationOnce(async () => void order.push('destroy'));
    await flush();
    const event = await close();
    expect(event.preventDefault).toHaveBeenCalled();
    expect(hooks.requestClose).toHaveBeenCalled();
    expect(order).toEqual(['flush', 'destroy']);
  });

  test('con cambios, si se puede cerrar, antes se vuelca el autoguardado', async () => {
    const order: string[] = [];
    attach({
      requestClose: async () => (order.push('ask'), true),
      beforeClose: async () => void order.push('flush'),
    });
    mocks.destroy.mockImplementationOnce(async () => void order.push('destroy'));
    await flush();
    await close();
    expect(order).toEqual(['ask', 'flush', 'destroy']);
  });

  test('con Cancelar no cierra ni vuelca nada', async () => {
    const hooks = attach({ requestClose: async () => false });
    await flush();
    await close();
    expect(mocks.destroy).not.toHaveBeenCalled();
    expect(hooks.beforeClose).not.toHaveBeenCalled();
  });

  test('si el diálogo falla, se cierra igualmente', async () => {
    attach({
      requestClose: async () => {
        throw new Error('diálogo roto');
      },
    });
    await flush();
    await close();
    expect(mocks.destroy).toHaveBeenCalled();
  });

  test('si el guardado de salida falla, se cierra igualmente', async () => {
    attach({
      beforeClose: async () => {
        throw new Error('almacén roto');
      },
    });
    await flush();
    await close();
    expect(mocks.destroy).toHaveBeenCalled();
  });

  test('si el guardado de salida no responde, se cierra pasado un tiempo', async () => {
    vi.useFakeTimers();
    try {
      attach({ beforeClose: () => new Promise(() => {}) });
      await vi.advanceTimersByTimeAsync(0);
      const closing = close();
      await vi.advanceTimersByTimeAsync(500);
      expect(mocks.destroy).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(5000);
      await closing;
      expect(mocks.destroy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('abrir desde el sistema', () => {
  test('al estar lista pide la canción con la que arrancó y la entrega', async () => {
    mocks.state.ready = '/x/a.chipgrid';
    mocks.readTextFile.mockResolvedValue('{}');
    const hooks = attach();
    await flush();
    expect(mocks.invoke).toHaveBeenCalledWith('frontend_ready');
    expect(hooks.openRequested).toHaveBeenCalledWith({ name: 'a.chipgrid', text: '{}', handle: '/x/a.chipgrid' });
  });

  test('sin canción de arranque no entrega nada', async () => {
    const hooks = attach();
    await flush();
    expect(hooks.openRequested).not.toHaveBeenCalled();
  });

  test('con la aplicación abierta, el evento entrega la canción', async () => {
    mocks.readTextFile.mockResolvedValue('{"a":1}');
    const hooks = attach();
    await flush();
    mocks.state.listener!({ payload: '/y/b.chipgrid' });
    await flush();
    expect(hooks.openRequested).toHaveBeenCalledWith({ name: 'b.chipgrid', text: '{"a":1}', handle: '/y/b.chipgrid' });
  });

  test('si no se puede leer, lo dice con el motivo', async () => {
    mocks.readTextFile.mockRejectedValue('ruta no permitida');
    const hooks = attach();
    await flush();
    mocks.state.listener!({ payload: '/y/b.chipgrid' });
    await flush();
    expect(hooks.openRequested).not.toHaveBeenCalled();
    expect(hooks.openFailed).toHaveBeenCalledWith(strings.file.systemError('ruta no permitida'));
  });
});

describe('arrastrar paquetes a la ventana', () => {
  const drag = (payload: unknown) => mocks.state.dragDrop!({ payload });

  test('mientras se arrastra un .chipgridpack lo dice, y al soltarlo lo entrega leído', async () => {
    mocks.readTextFile.mockImplementation(async (path: string) => `texto de ${path}`);
    const hooks = attach({ packsDropped: vi.fn(), packDragging: vi.fn() });
    await flush();
    drag({ type: 'enter', paths: ['/x/extra.chipgridpack', '/x/foto.png'], position: { x: 1, y: 1 } });
    expect(hooks.packDragging).toHaveBeenLastCalledWith(true);
    drag({ type: 'drop', paths: ['/x/extra.chipgridpack', '/x/foto.png', '/x/OTRO.CHIPGRIDPACK'], position: { x: 1, y: 1 } });
    expect(hooks.packDragging).toHaveBeenLastCalledWith(false);
    await flush();
    expect(hooks.packsDropped).toHaveBeenCalledWith([
      { name: 'extra.chipgridpack', text: 'texto de /x/extra.chipgridpack', handle: '/x/extra.chipgridpack' },
      { name: 'OTRO.CHIPGRIDPACK', text: 'texto de /x/OTRO.CHIPGRIDPACK', handle: '/x/OTRO.CHIPGRIDPACK' },
    ]);
  });

  test('otros archivos no cuentan, y salir de la ventana lo apaga', async () => {
    const hooks = attach({ packsDropped: vi.fn(), packDragging: vi.fn() });
    await flush();
    drag({ type: 'enter', paths: ['/x/a.chipgrid'], position: { x: 1, y: 1 } });
    expect(hooks.packDragging).toHaveBeenLastCalledWith(false);
    drag({ type: 'enter', paths: ['/x/b.chipgridpack'], position: { x: 1, y: 1 } });
    drag({ type: 'leave' });
    expect(hooks.packDragging).toHaveBeenLastCalledWith(false);
    drag({ type: 'drop', paths: ['/x/a.chipgrid'], position: { x: 1, y: 1 } });
    await flush();
    expect(hooks.packsDropped).not.toHaveBeenCalled();
  });

  test('si uno no se puede leer, lo dice y entrega los demás', async () => {
    mocks.readTextFile.mockImplementation(async (path: string) => {
      if (path.includes('roto')) throw 'sin permiso';
      return '{}';
    });
    const hooks = attach({ packsDropped: vi.fn(), packDragging: vi.fn() });
    await flush();
    drag({ type: 'drop', paths: ['/x/roto.chipgridpack', '/x/bien.chipgridpack'], position: { x: 1, y: 1 } });
    await flush();
    expect(hooks.openFailed).toHaveBeenCalledWith(strings.file.systemError('sin permiso'));
    expect(hooks.packsDropped).toHaveBeenCalledWith([{ name: 'bien.chipgridpack', text: '{}', handle: '/x/bien.chipgridpack' }]);
  });
});
