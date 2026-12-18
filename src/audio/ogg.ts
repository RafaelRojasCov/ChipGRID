/** Calidad VBR de Vorbis (escala -1..10 del paquete; 5 equivale a q0.5 de libvorbis, unos 160 kbps). */
const VBR_QUALITY = 5;
/** Muestras por llamada al codificador, para poder informar del avance. */
const BLOCK = 16384;

export interface OggInput {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  /** Avance de 0 a 1. */
  onProgress?: (fraction: number) => void;
}

/**
 * Codifica el audio estéreo a Ogg Vorbis (VBR, unos 160 kbps). El codificador (WASM en línea) se
 * carga al usarlo, para que no viaje en el trozo principal de la web.
 */
export async function encodeOgg({ left, right, sampleRate, onProgress }: OggInput): Promise<Uint8Array> {
  const { createOggEncoder } = await import('wasm-media-encoders');
  const encoder = await createOggEncoder();
  encoder.configure({ sampleRate, channels: 2, vbrQuality: VBR_QUALITY });

  const chunks: Uint8Array[] = [];
  for (let start = 0; start < left.length; start += BLOCK) {
    const end = Math.min(start + BLOCK, left.length);
    // La salida pertenece al codificador: hay que copiarla antes de la siguiente llamada.
    const out = encoder.encode([left.subarray(start, end), right.subarray(start, end)]);
    if (out.length > 0) chunks.push(out.slice());
    onProgress?.(end / left.length);
  }
  const tail = encoder.finalize();
  if (tail.length > 0) chunks.push(tail.slice());

  const result = new Uint8Array(chunks.reduce((total, c) => total + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    result.set(c, offset);
    offset += c.length;
  }
  return result;
}
