import { encodeMp3 } from './mp3';
import { encodeOgg } from './ogg';
import { renderLoop, renderSong } from './renderLoop';
import { createEngine } from './wasm';
import { encodeWav } from './wav';

/** Audio file formats the worker can encode. To add one, extend this union and `encode` below. */
export type ExportFormat = 'wav' | 'mp3' | 'ogg';

/** Lo que la ventana principal envía al worker: ya compilado y con los bytes del .wasm. */
export interface ExportRequest {
  format: ExportFormat;
  wasm: ArrayBuffer;
  words: Int32Array;
  /** Ticks of one pass: the pattern's, or the whole song's for scope `song`. */
  loopTicks: number;
  bpm: number;
  sampleRate: number;
  /** What `words` holds: one pattern (`compilePattern`) or the arrangement (`compileArrangement`). Default `pattern`. */
  scope?: 'pattern' | 'song';
  /** `Song.masterVolume`, 0..100 %, applied to the rendered mix. Default 100 (untouched). */
  masterVolume?: number;
}

export type ExportMessage =
  | { type: 'progress'; fraction: number }
  | { type: 'done'; bytes: ArrayBuffer }
  | { type: 'error'; message: string };

export type Post = (message: ExportMessage, transfer?: Transferable[]) => void;

type Stereo = { left: Float32Array; right: Float32Array };

/** Scales the mix in place by `volume` % (clamped to 0..100); 100 leaves it bit-identical. */
export function applyMasterGain(audio: Stereo, volume: number): Stereo {
  const gain = Math.min(100, Math.max(0, Number.isFinite(volume) ? volume : 100)) / 100;
  if (gain === 1) return audio;
  for (const channel of [audio.left, audio.right]) {
    for (let i = 0; i < channel.length; i++) channel[i]! *= gain;
  }
  return audio;
}

/** The format switch: every format gets the same (already gained) stereo mix. */
async function encode(format: ExportFormat, audio: Stereo, sampleRate: number): Promise<Uint8Array> {
  switch (format) {
    case 'mp3':
      return encodeMp3({ ...audio, sampleRate });
    case 'ogg':
      return encodeOgg({ ...audio, sampleRate });
    case 'wav':
      return encodeWav({ ...audio, sampleRate, loop: true });
  }
}

/** El trabajo del worker: toca el loop, lo codifica en el formato pedido y lo entrega. Nunca lanza: los fallos se avisan. */
export async function runExport(request: ExportRequest, post: Post): Promise<void> {
  try {
    const engine = await createEngine(request.sampleRate, request.wasm);
    const render = request.scope === 'song' ? renderSong : renderLoop;
    const audio = render(
      engine,
      request.words,
      request.loopTicks,
      request.bpm,
      request.sampleRate,
      (fraction) => post({ type: 'progress', fraction }),
    );
    applyMasterGain(audio, request.masterVolume ?? 100);
    const file = await encode(request.format, audio, request.sampleRate);
    // El archivo ocupa todo su buffer: se entrega sin copiarlo.
    post({ type: 'done', bytes: file.buffer as ArrayBuffer }, [file.buffer]);
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
}
