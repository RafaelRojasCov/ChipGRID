import { describe, expect, test } from 'vitest';
import { AUDIO_EXTENSIONS, BINARY_OPEN_TYPES, exportFileName, safeFileName, songFileName } from './files';

describe('songFileName', () => {
  test('añade la extensión', () => {
    expect(songFileName('Bosque')).toBe('Bosque.chipgrid');
  });

  test('quita lo que algún sistema no admite en un nombre', () => {
    expect(songFileName('a<b>c:d"e/f\\g|h?i*j')).toBe('a-b-c-d-e-f-g-h-i-j.chipgrid');
    expect(songFileName('línea\nnueva\u0000')).not.toMatch(/[\u0000-\u001f]/);
  });

  test('no deja nombres vacíos, ocultos ni con punto o espacio al final', () => {
    expect(songFileName('')).toBe('Sin título.chipgrid');
    expect(songFileName('   ')).toBe('Sin título.chipgrid');
    expect(songFileName('...')).toBe('Sin título.chipgrid');
    expect(songFileName('.oculto')).toBe('oculto.chipgrid');
    expect(songFileName('Hola. ')).toBe('Hola.chipgrid');
  });

  test('evita los nombres reservados de Windows', () => {
    for (const reserved of ['CON', 'nul', 'COM1', 'lpt9', 'Aux.']) {
      expect(songFileName(reserved)).toBe(`${reserved.replace(/\.$/, '')}_.chipgrid`);
    }
    expect(songFileName('Consola')).toBe('Consola.chipgrid');
  });

  test('limita el largo', () => {
    expect(songFileName('x'.repeat(500)).length).toBeLessThanOrEqual(100 + '.chipgrid'.length);
  });
});

describe('safeFileName', () => {
  test('es lo que songFileName hace, con la extensión que se pida', () => {
    expect(safeFileName('Bosque', 'wav')).toBe('Bosque.wav');
    expect(safeFileName('a/b:c', 'wav')).toBe('a-b-c.wav');
    expect(safeFileName('', 'wav')).toBe('Sin título.wav');
    expect(safeFileName('CON', 'wav')).toBe('CON_.wav');
    expect(songFileName('Bosque')).toBe(safeFileName('Bosque', 'chipgrid'));
  });
});

describe('exportFileName', () => {
  test('es «título - patrón.wav»', () => {
    expect(exportFileName('Bosque', 'Estribillo')).toBe('Bosque - Estribillo.wav');
    expect(exportFileName('Bosque', 'Estribillo', 'mp3')).toBe('Bosque - Estribillo.mp3');
  });

  test('no deja nada que algún sistema no admita, ni trae la extensión de canción', () => {
    const name = exportFileName('AC/DC: en vivo', 'Intro?*');
    expect(name).toBe('AC-DC- en vivo - Intro-.wav');
    expect(name).not.toContain('chipgrid');
  });

  test('con título o patrón vacíos sigue siendo un nombre válido y corto', () => {
    expect(exportFileName('', '')).toMatch(/\.wav$/);
    expect(exportFileName('x'.repeat(300), 'y').length).toBeLessThanOrEqual(100 + '.wav'.length);
  });
});

describe('abrir audio', () => {
  test('los formatos que se pueden importar, y el DPCM que se usa tal cual', () => {
    expect(AUDIO_EXTENSIONS).toEqual(['wav', 'mp3', 'ogg', 'flac', 'm4a', 'aac', 'dmc']);
    expect(BINARY_OPEN_TYPES.audio.extensions).toEqual(AUDIO_EXTENSIONS);
    expect(BINARY_OPEN_TYPES.audio.description).toBeTruthy();
  });
});
