import { useSyncExternalStore } from 'react';

/** What Play plays: the selected pattern on loop, or the whole timeline of patterns (arrangement). */
export type PlayMode = 'pattern' | 'song';

let current: PlayMode = 'pattern';
const listeners = new Set<() => void>();

export const getPlayMode = (): PlayMode => current;

export function setPlayMode(next: PlayMode): void {
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

export function subscribePlayMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const usePlayMode = (): PlayMode => useSyncExternalStore(subscribePlayMode, getPlayMode, getPlayMode);
