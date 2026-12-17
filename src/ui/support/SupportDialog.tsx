import { isTauri } from '@tauri-apps/api/core';
import { Bug, MessageSquare, Star, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { strings } from '../../i18n';
import { Button } from '../components/Button';
import { runSupportAction } from './actions';
import type { SupportAction } from './links';

export const DISMISSED_KEY = 'pulso8.supportDismissed';
const DELAY_MS = 2000;

function isDismissed(): boolean {
  try {
    return globalThis.localStorage?.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

const ACTIONS: readonly { action: SupportAction; icon: LucideIcon }[] = [
  { action: 'star', icon: Star },
  { action: 'feedback', icon: MessageSquare },
  { action: 'issue', icon: Bug },
];

/**
 * The welcome popup with the ways to support the project, opened once shortly after launch unless
 * the user chose not to see it again. Also listens for the native Help menu of the desktop app.
 */
export function SupportDialog() {
  const [open, setOpen] = useState(false);
  const [never, setNever] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    if (isDismissed()) return;
    const timer = setTimeout(() => {
      // Never on top of another modal (an unsaved-changes question, say).
      if (!document.querySelector('dialog[open]')) setOpen(true);
    }, DELAY_MS);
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
    if (never) {
      try {
        globalThis.localStorage?.setItem(DISMISSED_KEY, '1');
      } catch {
        // Not being able to remember it is not worth a failure.
      }
    }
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
