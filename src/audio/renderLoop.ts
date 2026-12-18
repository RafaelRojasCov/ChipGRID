import { TICKS_PER_BEAT } from '../song/types';
import type { OfflineEngine } from './wasm';

/** Lo que se mezcla al principio del archivo con la continuación de su final. */
const SEAM_SECONDS = 0.005;
/** Cuánto audio se pide al motor de una vez; entre una petición y otra se avisa del progreso. */
const CHUNK_SECONDS = 0.25;

/** Muestras que dura una vuelta del patrón. */
export function loopLength(loopTicks: number, bpm: number, sampleRate: number): number {
  return Math.round(((loopTicks * 60) / (bpm * TICKS_PER_BEAT)) * sampleRate);
}

/**
 * El patrón como un loop sin cortes. Se tocan dos vueltas y 5 ms más; se conserva la segunda, que ya
 * no tiene el arranque del motor, y sus primeros 5 ms se funden con los 5 ms sobrantes. Así el
 * principio del archivo continúa exactamente su final, también cuando la vuelta no es un número
 * entero de muestras o hay notas y filtros que no se reinician al volver.
 */
export function renderLoop(
  engine: OfflineEngine,
  words: Int32Array,
  loopTicks: number,
  bpm: number,
  sampleRate: number,
  onProgress?: (fraction: number) => void,
): { left: Float32Array; right: Float32Array } {
  return renderSeamless(engine, words, loopLength(loopTicks, bpm, sampleRate), sampleRate, onProgress);
}

/**
 * The whole arrangement (`compileArrangement` words, `totalTicks` = song ticks) as a seamless loop,
 * with the same technique as `renderLoop`: the file lasts exactly one pass of the song.
 */
export function renderSong(
  engine: OfflineEngine,
  words: Int32Array,
  totalTicks: number,
  bpm: number,
  sampleRate: number,
  onProgress?: (fraction: number) => void,
): { left: Float32Array; right: Float32Array } {
  return renderSeamless(engine, words, loopLength(totalTicks, bpm, sampleRate), sampleRate, onProgress);
}

/**
 * Plays two passes of `length` samples plus the seam and keeps only the second pass and the seam:
 * the first one is rendered and dropped, so memory stays at one pass even for a whole song.
 */
function renderSeamless(
  engine: OfflineEngine,
  words: Int32Array,
  length: number,
  sampleRate: number,
  onProgress?: (fraction: number) => void,
): { left: Float32Array; right: Float32Array } {
  const seam = Math.min(Math.round(SEAM_SECONDS * sampleRate), length);
  const total = 2 * length + seam;
  const chunk = Math.max(1, Math.round(CHUNK_SECONDS * sampleRate));

  engine.load(words);
  engine.play(0);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const tailLeft = new Float32Array(seam);
  const tailRight = new Float32Array(seam);
  onProgress?.(0);
  for (let done = 0; done < total; ) {
    // Chunks never straddle the end of a pass, so each one goes whole to one place.
    const boundary = done < length ? length : done < 2 * length ? 2 * length : total;
    const part = engine.render(Math.min(chunk, boundary - done));
    if (done >= 2 * length) {
      tailLeft.set(part.left, done - 2 * length);
      tailRight.set(part.right, done - 2 * length);
    } else if (done >= length) {
      left.set(part.left, done - length);
      right.set(part.right, done - length);
    }
    done += part.left.length;
    onProgress?.(done / total);
  }

  for (let i = 0; i < seam; i++) {
    // Empieza siendo la continuación del final y termina siendo la propia vuelta.
    const own = i / seam;
    left[i] = tailLeft[i]! * (1 - own) + left[i]! * own;
    right[i] = tailRight[i]! * (1 - own) + right[i]! * own;
  }
  return { left, right };
}
