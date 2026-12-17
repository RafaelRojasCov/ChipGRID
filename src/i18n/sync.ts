import { isTauri } from '@tauri-apps/api/core';
import { getLocale, strings, subscribeLocale } from './index';

/** Pushes the language to the native menu bar; failures are not worth surfacing. */
async function syncNativeMenu(locale: string): Promise<void> {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_menu_locale', { locale });
  } catch {
    // An older shell without the command keeps its menu language.
  }
}

function apply(): void {
  document.documentElement.lang = getLocale();
  document.title = strings.app.title;
  if (isTauri()) void syncNativeMenu(getLocale());
}

/** Keeps `<html lang>`, the document title and the native menu in step with the current language. */
export function startLocaleSync(): () => void {
  apply();
  return subscribeLocale(apply);
}
