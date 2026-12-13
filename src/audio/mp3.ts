/** Velocidad fija del MP3: 192 kbps, estéreo. */
const KBPS = 192;
/** Muestras por fotograma de MP3. */
const BLOCK = 1152;

export interface Mp3Input {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

/** Float32 (-1..1) a Int16, recortando lo que se pase. */
function toInt16(samples: Float32Array, start: number, end: number): Int16Array {
  const out = new Int16Array(end - start);
  for (let i = start; i < end; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]!));
    out[i - start] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

/**
 * Codifica el audio estéreo a MP3 (192 kbps CBR). El codificador se carga al usarlo, para que no
 * viaje en el trozo principal de la web.
 */
export async function encodeMp3({ left, right, sampleRate }: Mp3Input): Promise<Uint8Array> {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const encoder = new Mp3Encoder(2, sampleRate, KBPS);
  const chunks: Uint8Array[] = [];
  for (let start = 0; start < left.length; start += BLOCK) {
    const end = Math.min(start + BLOCK, left.length);
    const chunk = encoder.encodeBuffer(toInt16(left, start, end), toInt16(right, start, end));
    if (chunk.length > 0) chunks.push(chunk);
  }
  const tail = encoder.flush();
  if (tail.length > 0) chunks.push(tail);

  const out = new Uint8Array(chunks.reduce((total, c) => total + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}
