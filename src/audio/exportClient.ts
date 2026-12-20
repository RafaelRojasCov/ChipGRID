import { strings } from '../i18n';
import { type Compiled, compileArrangement, compilePattern } from '../song/compile';
import type { Song } from '../song/types';
import { patternTicks } from '../song/types';
import type { ExportFormat, ExportMessage, ExportRequest } from './exportRun';
import { assetUrl } from './wasm';

export type { ExportFormat, ExportMessage, ExportRequest };

export type ExportScope = 'pattern' | 'song';

export interface ExportPlan {
  words: Int32Array;
  /** Ticks of one pass: the pattern's, or the whole arrangement's for scope `song`. */
  loopTicks: number;
  bpm: number;
  /** Bars of one pass (for scope `song`, of the whole arrangement, repeats included). */
  bars: number;
  /** The pattern's name; for scope `song`, the song title. */
  patternName: string;
  /** Optional so plans built before scopes existed still type-check; `prepareExport` always sets them. */
  scope?: ExportScope;
  /** `Song.masterVolume`, applied by the worker to the rendered mix. */
  masterVolume?: number;
}

export type ExportPlanError = { error: 'nothing-to-export' } | { error: 'too-large' };

/**
 * Lo que se exporta es el patrón elegido (scope `pattern`) o la canción entera según su línea de
 * tiempo (scope `song`), compilado como al reproducirlo en bucle y sin escucha: los silencios, el
 * solo y la salida (Limpio o Televisor) cuentan igual. Si no sonaría ninguna nota, no hay nada que
 * exportar. A song past the engine's capacity gives `too-large`.
 */
export function prepareExport(
  song: Song,
  patternId: string,
  scope: ExportScope = 'pattern',
): ExportPlan | ExportPlanError {
  const masterVolume = song.masterVolume ?? 100;
  if (scope === 'song') {
    const patterns = new Map(song.patterns.map((p) => [p.id, p]));
    const clips = song.arrangement.filter((clip) => patterns.has(clip.patternId));
    if (clips.length === 0) return { error: 'nothing-to-export' };
    let compiled: Compiled;
    try {
      compiled = compileArrangement(song, { loop: true });
    } catch (error) {
      if (error instanceof Error && error.message === 'arrangement too large') return { error: 'too-large' };
      throw error;
    }
    if (compiled.noteCount === 0) return { error: 'nothing-to-export' };
    const bars = clips.reduce((sum, clip) => sum + patterns.get(clip.patternId)!.bars * Math.max(1, Math.floor(clip.repeat) || 1), 0);
    return {
      words: compiled.words,
      loopTicks: compiled.words[4]!,
      bpm: song.bpm,
      bars,
      patternName: song.title,
      scope,
      masterVolume,
    };
  }
  const pattern = song.patterns.find((p) => p.id === patternId);
  if (!pattern) return { error: 'nothing-to-export' };
  const compiled = compilePattern(song, patternId, { loop: true });
  if (compiled.noteCount === 0) return { error: 'nothing-to-export' };
  return {
    words: compiled.words,
    loopTicks: patternTicks(pattern, song.beatsPerBar),
    bpm: song.bpm,
    bars: pattern.bars,
    patternName: pattern.name,
    scope,
    masterVolume,
  };
}

/** The worker request for a plan: callers only add what the save target decides. */
export function exportRequest(
  plan: ExportPlan,
  target: { format: ExportFormat; wasm: ArrayBuffer; sampleRate: number },
): ExportRequest {
  return {
    ...target,
    words: plan.words,
    loopTicks: plan.loopTicks,
    bpm: plan.bpm,
    scope: plan.scope ?? 'pattern',
    masterVolume: plan.masterVolume ?? 100,
  };
}

/** Los bytes del motor, para el worker (que no puede resolver `public/` con una base relativa). */
let wasmLoading: Promise<ArrayBuffer> | null = null;
export function loadWasmBytes(): Promise<ArrayBuffer> {
  wasmLoading ??= (async () => {
    const response = await fetch(assetUrl('chipgrid.wasm'));
    if (!response.ok) throw new Error(strings.audio.engineFailed);
    return response.arrayBuffer();
  })();
  // Un fallo no se recuerda: la próxima vez se vuelve a intentar.
  wasmLoading.catch(() => (wasmLoading = null));
  return wasmLoading;
}

/** Lo que se usa de un Worker; permite probar sin uno. */
export interface WorkerLike {
  onmessage: ((event: MessageEvent<ExportMessage>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
}

function createExportWorker(): WorkerLike {
  return new Worker(new URL('./exportWorker.ts', import.meta.url), { type: 'module' });
}

export interface ExportJob {
  /** Los bytes del archivo (WAV o MP3). Si se cancela, rechaza con un `AbortError`. */
  result: Promise<Uint8Array>;
  /** Termina el worker: después no llega ningún aviso. */
  cancel(): void;
}

export function startExport(
  request: ExportRequest,
  onProgress: (fraction: number) => void,
  createWorker: () => WorkerLike = createExportWorker,
): ExportJob {
  let resolve!: (bytes: Uint8Array) => void;
  let reject!: (error: Error) => void;
  const result = new Promise<Uint8Array>((res, rej) => ((resolve = res), (reject = rej)));
  // Un rechazo por cancelar no debe quedar como error sin atender si nadie lo espera.
  result.catch(() => {});

  let worker: WorkerLike | null = null;
  let ended = false;
  /** Lo último que se hace: suelta el worker, que ya no puede avisar de nada, y resuelve. */
  const end = (settle: () => void) => {
    if (ended) return;
    ended = true;
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
    settle();
  };
  const fail = (reason: string) => end(() => reject(new Error(reason)));

  try {
    worker = createWorker();
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') onProgress(data.fraction);
      else if (data.type === 'done') end(() => resolve(new Uint8Array(data.bytes)));
      else fail(data.message);
    };
    worker.onerror = () => fail(strings.export.workerFailed);
    worker.onmessageerror = () => fail(strings.export.workerFailed);
    worker.postMessage(request);
  } catch {
    fail(strings.export.workerFailed);
  }

  return {
    result,
    cancel: () => end(() => reject(new DOMException('exportación cancelada', 'AbortError'))),
  };
}
