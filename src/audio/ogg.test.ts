import { describe, expect, test } from 'vitest';
import { encodeOgg } from './ogg';

function sine(sampleRate: number, seconds = 1) {
  const n = Math.round(sampleRate * seconds);
  const left = new Float32Array(n);
  for (let i = 0; i < n; i++) left[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
  return { left, right: left.slice(), sampleRate };
}

const ascii = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));

describe('encodeOgg', () => {
  test.each([44100, 48000])('%i Hz: contenedor Ogg con cabecera Vorbis', async (rate) => {
    const progress: number[] = [];
    const bytes = await encodeOgg({ ...sine(rate), onProgress: (f) => progress.push(f) });
    expect(bytes.length).toBeGreaterThan(1000);
    expect(ascii(bytes, 0, 4)).toBe('OggS');
    // Primera página: 27 bytes de cabecera + 1 de tabla de segmentos; el paquete empieza con 0x01 "vorbis".
    expect(ascii(bytes, 28, 7)).toBe('\x01vorbis');
    expect(progress.at(-1)).toBe(1);
  });
});
