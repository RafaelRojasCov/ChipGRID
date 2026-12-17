import { strings } from '../i18n';

export function isMac(): boolean {
  return /Mac|iPhone|iPad/.test(globalThis.navigator?.userAgent ?? '');
}
const system = isMac() ? 'mac' : 'other';

/** Cómo se escriben los atajos en este sistema. */
export const SHORTCUTS = {
  get toggle() { return strings.shortcuts.toggle; },
  get stop() { return strings.shortcuts.stop[system]; },
  get undo() { return strings.shortcuts.undo[system]; },
  get redo() { return strings.shortcuts.redo[system]; },
  get open() { return strings.menu.shortcuts.open[system]; },
  get save() { return strings.menu.shortcuts.save[system]; },
  get saveAs() { return strings.menu.shortcuts.saveAs[system]; },
  get zoom() { return strings.roll.zoomHint[system]; },
};

/** ¿Es un clic derecho? En macOS también lo es Ctrl + clic; en los demás sistemas, no. */
export function isSecondaryClick(event: { button: number; ctrlKey: boolean }): boolean {
  return event.button === 2 || (isMac() && event.button === 0 && event.ctrlKey);
}
