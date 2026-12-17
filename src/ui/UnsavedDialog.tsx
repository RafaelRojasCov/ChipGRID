import { useEffect, useId, useRef } from 'react';
import { strings } from '../i18n';
import { Button } from './components/Button';
import { useFileUi } from './fileUi';

/** «¿Guardar los cambios?»: un diálogo nativo, modal, con el foco en Guardar. */
export function UnsavedDialog() {
  const unsaved = useFileUi((s) => s.unsaved);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (unsaved && !element.open) {
      element.showModal();
      element.querySelector('button')?.focus();
    } else if (!unsaved && element.open) {
      element.close();
    }
  }, [unsaved]);

  const answer = (choice: 'save' | 'discard' | 'cancel') => () => unsaved?.resolve(choice);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        // Escape: se cancela por nuestra cuenta, para que la respuesta quede dicha.
        event.preventDefault();
        unsaved?.resolve('cancel');
      }}
      className="m-auto w-[28rem] max-w-[90vw] rounded-well border border-edge bg-panel p-6 text-ink backdrop:bg-sunken/70"
    >
      {unsaved && (
        <>
          <h2 id={titleId} className="text-title font-medium">
            {strings.unsaved.title(unsaved.title)}
          </h2>
          <p id={bodyId} className="mt-2 text-ink-soft">
            {strings.unsaved.body}
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={answer('save')}>{strings.unsaved.save}</Button>
            <Button onClick={answer('discard')}>{strings.unsaved.discard}</Button>
            <Button onClick={answer('cancel')}>{strings.unsaved.cancel}</Button>
          </div>
        </>
      )}
    </dialog>
  );
}
