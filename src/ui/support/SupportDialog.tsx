import { isTauri } from '@tauri-apps/api/core';
import { Bug, MessageSquare, Star, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { strings } from '../../i18n';
import { getMigrated } from '../../platform/legacyStorage';
import { Button } from '../components/Button';
import { runSupportAction } from './actions';
import type { SupportAction } from './links';

export const DISMISSED_KEY = 'chipgrid.supportDismissed';
export const LAST_SHOWN_KEY = 'chipgrid.supportLastShown';
/** The popup waits for 5 to 10 minutes of use, so it never interrupts the first minutes. */
export const MIN_DELAY_MS = 5 * 60_000;
export const MAX_DELAY_MS = 10 * 60_000;
/** If another dialog is open when the time comes, look again after this long. */
const RETRY_MS = 30_000;

const read = (key: string): string | null => {
  try {
    return getMigrated(globalThis.localStorage, key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Not being able to remember it is not worth a failure.
  }
};

/** Local calendar day, `2026-12-17`. */
export function dayOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Not if the user asked never to see it, nor if it already appeared today. */
export function isDue(now: Date): boolean {
  return read(DISMISSED_KEY) !== '1' && read(LAST_SHOWN_KEY) !== dayOf(now);
}

const ACTIONS: readonly { action: SupportAction; icon: LucideIcon }[] = [
  { action: 'star', icon: Star },
  { action: 'feedback', icon: MessageSquare },
  { action: 'issue', icon: Bug },
];

/**
 * The welcome popup with the ways to support the project, opened after 5 to 10 minutes of use, at most
 * once a day, unless the user chose not to see it again. Also listens for the native Help menu of the desktop app.
 */
export function SupportDialog() {
  const [open, setOpen] = useState(false);
  const [never, setNever] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    if (!isDue(new Date())) return;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      // The day may have changed, or another window may have shown it, while this one was open.
      if (!isDue(new Date())) return;
      // Never on top of another modal (an unsaved-changes question, say).
      if (document.querySelector('dialog[open]')) {
        timer = setTimeout(attempt, RETRY_MS);
        return;
      }
      write(LAST_SHOWN_KEY, dayOf(new Date()));
      setOpen(true);
    };
    timer = setTimeout(attempt, MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS));
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<SupportAction>('help-action', (event) => void runSupportAction(event.payload)),
      )
      .then((unlisten) => {
        if (cancelled) unlisten();
        else stop = unlisten;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      element.querySelector('button')?.focus();
    } else if (!open && element.open) {
      element.close();
    }
  }, [open]);

  const close = () => {
    if (never) write(DISMISSED_KEY, '1');
    setOpen(false);
  };

  const t = strings.support;
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className="m-auto w-[28rem] max-w-[90vw] rounded-well border border-edge bg-panel p-6 text-ink backdrop:bg-sunken/70"
    >
      {open && (
        <>
          <h2 id={titleId} className="text-title font-medium">
            {t.title}
          </h2>
          <p id={bodyId} className="mt-2 text-ink-soft">
            {t.intro}
          </p>
          <ul className="mt-4 flex flex-col gap-2">
            {ACTIONS.map(({ action, icon: Icon }) => (
              <li key={action} className="flex items-center gap-3">
                <Button icon={Icon} onClick={() => void runSupportAction(action)}>
                  {t[action].label}
                </Button>
                <span className="text-label text-ink-soft">{t[action].hint}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-label text-ink-soft">{t.laterHint}</p>
          <div className="mt-6 flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-ink-soft">
              <input type="checkbox" checked={never} onChange={(event) => setNever(event.target.checked)} />
              {t.dontShowAgain}
            </label>
            <Button onClick={close}>{t.close}</Button>
          </div>
        </>
      )}
    </dialog>
  );
}
