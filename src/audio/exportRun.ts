import { encodeMp3 } from './mp3';
import { renderLoop } from './renderLoop';
import { createEngine } from './wasm';
import { encodeWav } from './wav';

/** Lo que la ventana principal envía al worker: ya compilado y con los bytes del .wasm. */
export interface ExportRequest {
  format: 'wav' | 'mp3';
  wasm: ArrayBuffer;
  words: Int32Array;
  loopTicks: number;
  bpm: number;
  sampleRate: number;
}

export type ExportMessage =
  | { type: 'progress'; fraction: number }
  | { type: 'done'; bytes: ArrayBuffer }
  | { type: 'error'; message: string };

export type Post = (message: ExportMessage, transfer?: Transferable[]) => void;

/** El trabajo del worker: toca el loop, lo codifica en el formato pedido y lo entrega. Nunca lanza: los fallos se avisan. */
export async function runExport(request: ExportRequest, post: Post): Promise<void> {
  try {
    const engine = await createEngine(request.sampleRate, request.wasm);
    const audio = renderLoop(
      engine,
      request.words,
      request.loopTicks,
      request.bpm,
      request.sampleRate,
      (fraction) => post({ type: 'progress', fraction }),
    );
    const file =
      request.format === 'mp3'
        ? await encodeMp3({ ...audio, sampleRate: request.sampleRate })
        : encodeWav({ ...audio, sampleRate: request.sampleRate, loop: true });
    // El archivo ocupa todo su buffer: se entrega sin copiarlo.
    post({ type: 'done', bytes: file.buffer as ArrayBuffer }, [file.buffer]);
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
}
