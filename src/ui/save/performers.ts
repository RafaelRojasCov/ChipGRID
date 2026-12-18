import { exportRequest, type ExportPlan, type ExportPlanError, type ExportScope, loadWasmBytes, startExport } from '../../audio/exportClient';
import { strings } from '../../i18n';
import { BINARY_TYPES, type FilePort } from '../../platform/files';
import type { SaveRequest } from './saveTypes';

/**
 * Lo que escribe cada formato cuando se pulsa Guardar en la ventana. Antes de escribir miran la
 * señal: una petición que la ventana ya dio por cancelada no escribe nada.
 */

type Perform = SaveRequest['perform'];
type AudioFormat = 'wav' | 'mp3' | 'ogg';

const reasonOf = (error: unknown) => (error instanceof Error && error.message ? error.message : strings.file.unknownError);

/** Escribe un texto (la canción, o un paquete) y pasa a `onWritten` el handle para volver a escribir ahí. */
export function songPerformer(text: string, files: FilePort, onWritten: (handle: unknown) => void): Perform {
  return async (target, _onProgress, signal) => {
    if (signal.aborted) return;
    onWritten(await files.writeTarget(target, new TextEncoder().encode(text), 'application/json'));
  };
}

/** What the worker needs for a scope: a ready plan, or the reason there is nothing to render. */
export type PlanFor = (scope: ExportScope) => ExportPlan | ExportPlanError;

/**
 * Calcula el WAV, MP3 u OGG (del patrón o de la canción entera) en el worker, avisando del
 * progreso, y lo escribe. Abortar la señal termina el worker y no escribe nada. Si el cálculo
 * falla, rechaza con la frase entera. `plans` puede ser un plan fijo (patrón) o una función por alcance.
 */
export function audioPerformer(plans: ExportPlan | PlanFor, files: FilePort): Perform {
  const planFor: PlanFor = typeof plans === 'function' ? plans : () => plans;
  /** Lo último calculado: si escribir falla, reintentar (en otra carpeta o con otro nombre) no lo calcula otra vez. */
  let computed: { format: AudioFormat; scope: ExportScope; sampleRate: number; bytes: Uint8Array } | null = null;
  return async (target, onProgress, signal) => {
    const format: AudioFormat = target.format === 'mp3' || target.format === 'ogg' ? target.format : 'wav';
    const scope: ExportScope = target.scope ?? 'pattern';
    if (signal.aborted) return;
    const reusable = computed?.format === format && computed.scope === scope && computed.sampleRate === target.sampleRate;
    let bytes: Uint8Array = reusable ? computed!.bytes : new Uint8Array();
    if (!reusable) {
      const plan = planFor(scope);
      if ('error' in plan) {
        throw new Error(plan.error === 'too-large' ? strings.export.tooLarge : strings.export.nothing);
      }
      try {
        const wasm = await loadWasmBytes();
        if (signal.aborted) return;
        const job = startExport(exportRequest(plan, { format, wasm, sampleRate: target.sampleRate }), onProgress);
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
    }
    // Se canceló justo cuando terminaba: lo calculado no se escribe.
    if (signal.aborted) return;
    computed = { format, scope, sampleRate: target.sampleRate, bytes };
    await files.writeTarget(target, bytes, BINARY_TYPES[format].mime);
    computed = null;
  };
}
