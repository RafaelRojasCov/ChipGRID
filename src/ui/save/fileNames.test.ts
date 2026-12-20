import { expect, test } from 'vitest';
import { baseNameOf, finalFileName } from './fileNames';

test('añade la extensión del formato', () => {
  expect(finalFileName('Aventura', 'wav')).toBe('Aventura.wav');
  expect(finalFileName('Aventura', 'mp3')).toBe('Aventura.mp3');
  expect(finalFileName('Aventura', 'song')).toBe('Aventura.chipgrid');
  expect(finalFileName('Aventura', 'pack')).toBe('Aventura.chipgridpack');
});

test('no la repite', () => {
  expect(finalFileName('Aventura.wav', 'wav')).toBe('Aventura.wav');
  expect(finalFileName('Aventura.WAV', 'wav')).toBe('Aventura.wav');
  expect(finalFileName('  Aventura.wav  ', 'wav')).toBe('Aventura.wav');
});

test('cambia una extensión conocida por la del formato', () => {
  expect(finalFileName('Aventura.wav', 'mp3')).toBe('Aventura.mp3');
  expect(finalFileName('Aventura.chipgrid', 'wav')).toBe('Aventura.wav');
  expect(finalFileName('Aventura.chipgridpack', 'song')).toBe('Aventura.chipgrid');
});

test('deja las desconocidas como parte del nombre', () => {
  expect(finalFileName('v1.2', 'wav')).toBe('v1.2.wav');
  expect(finalFileName('Aventura.flac', 'mp3')).toBe('Aventura.flac.mp3');
});

test('limpia como safeFileName', () => {
  expect(finalFileName('a/b', 'song')).toBe('a-b.chipgrid');
  expect(finalFileName('', 'song')).toBe('Sin título.chipgrid');
  expect(finalFileName('.wav', 'wav')).toBe('Sin título.wav');
});

test('el nombre de un archivo del mismo formato, sin la extensión', () => {
  expect(baseNameOf('Aventura.wav', 'wav')).toBe('Aventura');
  expect(baseNameOf('Aventura.WAV', 'wav')).toBe('Aventura');
  expect(baseNameOf('Bosque.chipgrid', 'song')).toBe('Bosque');
  expect(baseNameOf('Aventura.wav', 'mp3')).toBeNull();
  expect(baseNameOf('Bosque.chipgridpack', 'song')).toBeNull();
  expect(baseNameOf('wav', 'wav')).toBeNull();
});
