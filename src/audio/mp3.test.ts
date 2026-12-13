import { describe, expect, test } from 'vitest';
import { encodeMp3 } from './mp3';

function sine(sampleRate: number, seconds = 1) {
  const n = Math.round(sampleRate * seconds);
  const left = new Float32Array(n);
  for (let i = 0; i < n; i++) left[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
  return { left, right: left.slice(), sampleRate };
}

/** Posición del primer fotograma MP3 (tras una etiqueta ID3, si la hay). */
function firstFrame(bytes: Uint8Array): number {
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size = (bytes[6]! << 21) | (bytes[7]! << 14) | (bytes[8]! << 7) | bytes[9]!;
    return 10 + size;
  }
  return 0;
}

describe('encodeMp3', () => {
  test('empieza con una cabecera MP3 válida', async () => {
    const bytes = await encodeMp3(sine(44100));
    const at = firstFrame(bytes);
    expect(bytes[at]).toBe(0xff);
    expect(bytes[at + 1]! & 0xe0).toBe(0xe0);
  });

  test('192 kbps: el tamaño es el esperado', async () => {
    const bytes = await encodeMp3(sine(44100));
    expect(bytes.length).toBeGreaterThan(23000);
    expect(bytes.length).toBeLessThan(26000);
  });

  test('48 kHz también', async () => {
    const bytes = await encodeMp3(sine(48000));
    const at = firstFrame(bytes);
    expect(bytes[at]).toBe(0xff);
    expect(bytes[at + 1]! & 0xe0).toBe(0xe0);
    // Bits 3-2 del tercer byte: índice de frecuencia; 1 = 48 kHz.
    expect((bytes[at + 2]! >> 2) & 3).toBe(1);
  });

  test('no está mudo', async () => {
    const bytes = await encodeMp3(sine(44100));
    const data = bytes.slice(firstFrame(bytes) + 4);
    expect(new Set(data).size).toBeGreaterThan(1);
  });

  test('silencio total no falla', async () => {
    const n = 44100;
    const bytes = await encodeMp3({ left: new Float32Array(n), right: new Float32Array(n), sampleRate: 44100 });
    expect(bytes.length).toBeGreaterThan(0);
  });
});
