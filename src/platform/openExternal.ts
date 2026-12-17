import { isTauri } from '@tauri-apps/api/core';

/** Opens a link in the system browser (desktop) or a new tab (web). */
export async function openExternal(url: string): Promise<void> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_url', { url });
      return;
    } catch {
      // Fall through to the browser way.
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
