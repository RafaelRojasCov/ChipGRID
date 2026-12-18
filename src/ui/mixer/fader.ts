/** Pure helpers for the vertical faders (percent <-> pointer position, keyboard steps). */

export const FADER_MAX = 100;

const clamp = (value: number) => Math.min(FADER_MAX, Math.max(0, Math.round(value)));

/** Percent for a pointer at `y` over a fader whose track spans `top`..`top + height`. Top is 100 %. */
export function percentFromY(y: number, top: number, height: number): number {
  if (height <= 0) return 0;
  return clamp(((top + height - y) / height) * FADER_MAX);
}

/** New percent after a key press, or null if the key does nothing. */
export function percentFromKey(key: string, shift: boolean, value: number): number | null {
  const step = shift ? 10 : 1;
  switch (key) {
    case 'ArrowUp':
    case 'ArrowRight':
      return clamp(value + step);
    case 'ArrowDown':
    case 'ArrowLeft':
      return clamp(value - step);
    case 'PageUp':
      return clamp(value + 10);
    case 'PageDown':
      return clamp(value - 10);
    case 'Home':
      return 0;
    case 'End':
      return FADER_MAX;
    default:
      return null;
  }
}
