// Renders one mono WAV per track of examples/Aventura.chipgrid plus pattern.json, for the landing page.
// Run with `pnpm stems`; it uses the same engine, compile and loop render as the app's export.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loopLength, renderLoop } from '../src/audio/renderLoop';
import { createEngine } from '../src/audio/wasm';
import { compilePattern } from '../src/song/compile';
import { parseSong } from '../src/song/file';
import { isDrumKind, patternTicks, TICKS_PER_STEP } from '../src/song/types';

const RATE = 44100;
const IDS = ['melodia', 'armonia', 'bajo', 'ruido', 'samples'];
const out = new URL('../docs/assets/stems/', import.meta.url);
const wasm = readFileSync(new URL('../public/chipgrid.wasm', import.meta.url));

function monoWav(samples: Float32Array): Buffer {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  // One common gain (1.0) for every stem: no per-stem normalization.
  samples.forEach((s, i) => buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  return buf;
}

test('render stems', async () => {
  const song = parseSong(readFileSync(new URL('../examples/Aventura.chipgrid', import.meta.url), 'utf8'));
  if (!song.ok) throw new Error('Aventura.chipgrid is damaged');
  const base = song.song;
  const pattern = base.patterns[0]!;
  const ticks = patternTicks(pattern, base.beatsPerBar);
  const stepsPerBar = (base.beatsPerBar * 96) / TICKS_PER_STEP;
  const totalSteps = pattern.bars * stepsPerBar;
  const length = loopLength(ticks, base.bpm, RATE);
  mkdirSync(out, { recursive: true });

  const tracks = [];
  let peak = 0;
  for (const [index, id] of IDS.entries()) {
    const track = base.tracks[index]!;
    // Solo this track: the others are muted, exactly as the mixer would do it.
    const solo = structuredClone(base);
    solo.tracks.forEach((t, i) => {
      t.muted = i !== index;
      t.solo = false;
    });
    const { words } = compilePattern(solo, pattern.id, { loop: true });
    const audio = renderLoop(await createEngine(RATE, wasm), words, ticks, base.bpm, RATE);
    expect(audio.left.length).toBe(length);
    const mono = new Float32Array(length);
    for (let i = 0; i < length; i++) mono[i] = (audio.left[i]! + audio.right[i]!) / 2;
    for (const s of mono) peak = Math.max(peak, Math.abs(s));
    writeFileSync(new URL(`${id}.wav`, out), monoWav(mono));

    const rowSteps = (pitch?: number): number[] => {
      const steps = new Array<number>(totalSteps).fill(0);
      for (const n of pattern.notes) {
        if (n.trackId === track.id && n.start < ticks && (pitch === undefined || n.pitch === pitch)) {
          steps[Math.floor(n.start / TICKS_PER_STEP)] = 1;
        }
      }
      return steps;
    };
    const entry: Record<string, unknown> = { id, name: track.name, kind: track.kind, steps: rowSteps() };
    if (isDrumKind(track.kind) && track.kit) {
      entry.rows = track.kit.map((hit, pitch) => ({ name: hit.name, steps: rowSteps(pitch) }));
    }
    tracks.push(entry);
  }
  expect(peak).toBeLessThanOrEqual(1);
  const loopSeconds = length / RATE;
  const json = { bpm: base.bpm, bars: pattern.bars, beatsPerBar: base.beatsPerBar, stepsPerBar, loopSeconds, tracks };
  writeFileSync(new URL('pattern.json', out), `${JSON.stringify(json)}\n`);
});
