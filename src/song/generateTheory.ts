import { SCALE_INTERVALS } from './scales';
import type { DrumHit, ScaleKind } from './types';

/** Building blocks of the music generator: seeded randomness, chords and drum kit roles. */

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a over the joined parts: independent streams per role keep locked tracks from shifting others. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of parts.join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)]!;

export const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** Intervals used for chords and melody. Chromatic borrows a parent mode so chords stay tonal. */
export function harmonicIntervals(kind: ScaleKind, dark: boolean): readonly number[] {
  if (kind === 'chromatic') return dark ? SCALE_INTERVALS.minor : SCALE_INTERVALS.major;
  return SCALE_INTERVALS[kind];
}

/** Nearest scale interval; ties go down. */
export function snapToScale(interval: number, scale: readonly number[]): number {
  for (let d = 0; d < 12; d++) {
    if (scale.includes(mod12(interval - d))) return mod12(interval - d);
    if (scale.includes(mod12(interval + d))) return mod12(interval + d);
  }
  return 0;
}

/** Root, third and fifth (intervals from the scale root) built only from scale tones; may be a sus chord. */
export function buildChord(root: number, scale: readonly number[]): number[] {
  const has = (d: number) => scale.includes(mod12(root + d));
  const third = [4, 3, 5, 2].find(has);
  const fifth = [7, 6, 8].find(has);
  const tones = [root];
  if (third !== undefined) tones.push(mod12(root + third));
  if (fifth !== undefined && !tones.includes(mod12(root + fifth))) tones.push(mod12(root + fifth));
  return tones;
}

export type DrumRole = 'kick' | 'snare' | 'hat' | 'openHat' | 'crash' | 'tom';

const NAME_ROLES: [DrumRole, RegExp][] = [
  ['crash', /crash|platillo|cymbal|ride/],
  ['openHat', /abierto|open/],
  ['hat', /hat|shaker|hh/],
  ['kick', /bombo|kick|bass drum|\bbd\b/],
  ['tom', /tom|timbal|timpani/],
  ['snare', /caja|snare|palmas|clap|rim|chasquido/],
];

const plain = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Kit row per drum role: by hit name, else noise by period (low = bright) and DPCM by row order. */
export function kitRoles(kit: readonly DrumHit[], kind: 'noise' | 'dpcm'): Partial<Record<DrumRole, number>> {
  const roles: Partial<Record<DrumRole, number>> = {};
  const unnamed: number[] = [];
  kit.forEach((hit, row) => {
    const role = NAME_ROLES.find(([, re]) => re.test(plain(hit.name)))?.[0];
    if (!role) unnamed.push(row);
    else if (roles[role] === undefined) roles[role] = row;
  });
  for (const row of unnamed) {
    if (kind === 'noise') {
      const role: DrumRole = kit[row]!.pitch <= 4 ? 'hat' : 'snare';
      roles[role] ??= row;
    } else {
      const role = (['kick', 'snare', 'tom'] as const).find((r) => roles[r] === undefined);
      if (role) roles[role] = row;
    }
  }
  return roles;
}
