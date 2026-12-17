import { type ExportPlan, loadWasmBytes, startExport } from '../../audio/exportClient';
import { strings } from '../../i18n';
import { BINARY_TYPES, type FilePort } from '../../platform/files';
import type { SaveRequest } from './saveTypes';

/**
 * Lo que escribe cada formato cuando se pulsa Guardar en la ventana. Antes de escribir miran la
 * señal: una petición que la ventana ya dio por cancelada no escribe nada.
 */

type Perform = SaveRequest['perform'];

const reasonOf = (error: unknown) => (error instanceof Error && error.message ? error.message : strings.file.unknownError);

/** Escribe un texto (la canción, o un paquete) y pasa a `onWritten` el handle para volver a escribir ahí. */
export function songPerformer(text: string, files: FilePort, onWritten: (handle: unknown) => void): Perform {
  return async (target, _onProgress, signal) => {
    if (signal.aborted) return;
    onWritten(await files.writeTarget(target, new TextEncoder().encode(text), 'application/json'));
  };
}

/**
 * Calcula el WAV o el MP3 del patrón en el worker, avisando del progreso, y lo escribe. Abortar la
 * señal termina el worker y no escribe nada. Si el cálculo falla, rechaza con la frase entera.
 */
export function audioPerformer(plan: ExportPlan, files: FilePort): Perform {
  /** Lo último calculado: si escribir falla, reintentar (en otra carpeta o con otro nombre) no lo calcula otra vez. */
  let computed: { format: 'wav' | 'mp3'; sampleRate: number; bytes: Uint8Array } | null = null;
  return async (target, onProgress, signal) => {
    const format = target.format === 'mp3' ? 'mp3' : 'wav';
    if (signal.aborted) return;
    const reusable = computed?.format === format && computed.sampleRate === target.sampleRate;
    let bytes: Uint8Array = reusable ? computed!.bytes : new Uint8Array();
    if (!reusable) try {
      const wasm = await loadWasmBytes();
      if (signal.aborted) return;
      const job = startExport(
        { format, wasm, words: plan.words, loopTicks: plan.loopTicks, bpm: plan.bpm, sampleRate: target.sampleRate },
        onProgress,
      );
      const stop = () => job.cancel();
      signal.addEventListener('abort', stop, { once: true });
      try {
        bytes = await job.result;
      } finally {
        signal.removeEventListener('abort', stop);
      }
    } catch (error) {
      if (signal.aborted) return;
      throw new Error(strings.export.failed(reasonOf(error)));
    }
    // Se canceló justo cuando terminaba: lo calculado no se escribe.
    if (signal.aborted) return;
    computed = { format, sampleRate: target.sampleRate, bytes };
    await files.writeTarget(target, bytes, BINARY_TYPES[format].mime);
    computed = null;
  };
}
