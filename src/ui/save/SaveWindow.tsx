import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { strings } from '../../i18n';
import { FolderError, type FolderPort } from '../../platform/folders';
import { Button } from '../components/Button';
import { Segmented } from '../components/Segmented';
import { finalFileName } from './fileNames';
import { FolderBrowser, folderName, useFolders } from './FolderBrowser';
import { lastFolders, memoryOf } from './lastFolders';
import { SAVE_EXTENSIONS, type SampleRate, type SaveFormat, type SaveScope, type SaveTarget } from './saveTypes';
import { type PendingSave, useSaveUi } from './saveUi';

const t = strings.save;
const rateOptions = () => ([44100, 48000] as const).map((value) => ({ value, label: strings.export.rates[value] }));

/** Lo que se está haciendo con el botón Guardar. */
type Phase =
  | { kind: 'idle' }
  /** Preguntando al sistema si el archivo ya existe. */
  | { kind: 'checking' }
  /** Ya existe: «¿Reemplazarlo?». */
  | { kind: 'confirm'; target: SaveTarget; folder: string | null }
  /** `perform` trabajando; `fraction` de 0 a 1. */
  | { kind: 'working'; fraction: number };

const isAudio = (format: SaveFormat) => format === 'wav' || format === 'mp3' || format === 'ogg';
const reasonOf = (error: unknown) => (error instanceof Error && error.message ? error.message : strings.file.unknownError);

/** Un error de carpetas trae el motivo; el de `perform`, el mensaje entero. */
function failureOf(error: unknown): string {
  if (error instanceof FolderError || !(error instanceof Error) || !error.message) return t.failed(reasonOf(error));
  return error.message;
}

/**
 * La ventana de guardado de ChipGRID: un `<dialog>` modal que se abre con `saveUi.ask`. Va montada una
 * vez en la app, junto a `<UnsavedDialog />`.
 */
export function SaveWindow() {
  const pending = useSaveUi((s) => s.pending);
  const folders = useSaveUi((s) => s.folders);
  const dialog = useRef<HTMLDialogElement>(null);
  /** Lo que hace Escape: lo pone la petición abierta. */
  const cancel = useRef<() => void>(() => {});
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (pending) {
      if (!element.open) element.showModal();
      // Con cada petición, el foco empieza en el nombre, ya elegido para escribir encima.
      const name = element.querySelector<HTMLInputElement>('input[data-save-name]');
      name?.focus();
      name?.select();
    } else if (element.open) {
      element.close();
    }
  }, [pending]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Escape: se cancela por nuestra cuenta, para parar también lo que se esté guardando.
        event.preventDefault();
        cancel.current();
      }}
      className="m-auto w-[44rem] max-w-[90vw] rounded-well border border-edge bg-panel p-6 text-ink backdrop:bg-sunken/70"
    >
      {pending && (
        <SaveForm
          key={pending.id}
          pending={pending}
          folders={folders}
          titleId={titleId}
          cancelRef={cancel}
        />
      )}
    </dialog>
  );
}

interface SaveFormProps {
  pending: PendingSave;
  folders: FolderPort | null;
  titleId: string;
  cancelRef: RefObject<() => void>;
}

/** Lo de dentro de la ventana, para una petición: empieza de cero con cada una. */
function SaveForm({ pending, folders, titleId, cancelRef }: SaveFormProps) {
  const { request } = pending;
  const [format, setFormat] = useState<SaveFormat>(request.initial);
  const [scope, setScope] = useState<SaveScope>(
    request.scope && request.scope.songAvailable ? request.scope.initial : 'pattern',
  );
  /** The whole song is named after the song; a pattern, after the pattern. */
  const proposed = (next: SaveFormat, nextScope: SaveScope = scope) =>
    isAudio(next) && nextScope === 'song' && request.scope
      ? request.scope.songName
      : (request.names[next] ?? request.names[request.initial] ?? '');
  const [name, setName] = useState(() => proposed(request.initial));
  /** Escrito o elegido a mano: se queda al cambiar de formato. */
  const [edited, setEdited] = useState(false);
  const [rate, setRate] = useState<SampleRate>(44100);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [failure, setFailure] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [folderDraft, setFolderDraft] = useState('');

  const nav = useFolders(folders, memoryOf(request.initial));
  const nameInput = useRef<HTMLInputElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const newFolderButton = useRef<HTMLButtonElement>(null);
  const control = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const ids = { name: useId(), extension: useId(), question: useId() };

  // Cerrar o pasar a otra petición para lo que se esté guardando: no se escribe nada.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      control.current?.abort();
    };
  }, []);

  const cancel = () => {
    control.current?.abort();
    pending.resolve(null);
  };
  useEffect(() => {
    cancelRef.current = cancel;
  });

  const audio = isAudio(format);
  const blocked = audio && scope === 'pattern' && request.audioDisabled;
  const busy = phase.kind !== 'idle';
  /** En el escritorio, sin carpeta todavía no hay dónde guardar. */
  const noFolder = folders !== null && nav.path === null;
  const extension = SAVE_EXTENSIONS[format];

  const focusLater = (target: RefObject<HTMLElement | null>) => requestAnimationFrame(() => target.current?.focus());

  const changeFormat = (next: SaveFormat) => {
    setFormat(next);
    if (!edited) setName(proposed(next));
  };

  const changeScope = (next: SaveScope) => {
    setScope(next);
    if (!edited) setName(proposed(format, next));
  };

  async function write(target: SaveTarget, folder: string | null) {
    // Ya hay uno en marcha: un segundo clic no empieza otro.
    if (control.current) return;
    const controller = new AbortController();
    control.current = controller;
    setPhase({ kind: 'working', fraction: 0 });
    focusLater(cancelButton);
    try {
      await request.perform(
        target,
        (fraction) => {
          if (!controller.signal.aborted) setPhase({ kind: 'working', fraction });
        },
        controller.signal,
      );
    } catch (error) {
      if (controller.signal.aborted || !alive.current) return;
      control.current = null;
      setPhase({ kind: 'idle' });
      setFailure(failureOf(error));
      focusLater(nameInput);
      return;
    }
    if (controller.signal.aborted || !alive.current) return;
    control.current = null;
    if (folder !== null) void lastFolders.set(memoryOf(target.format), folder);
    pending.resolve(target);
  }

  async function save() {
    if (blocked || busy || noFolder) return;
    setFailure(null);
    const fileName = finalFileName(name, format);
    const folder = folders ? nav.path : null;
    const target: SaveTarget = {
      format,
      fileName,
      path: folders && folder !== null ? folders.join(folder, fileName) : null,
      sampleRate: rate,
      scope: audio && request.scope ? scope : undefined,
    };
    if (folders && target.path !== null) {
      // Lo pregunta al sistema de archivos, no a la lista: en un disco sin mayúsculas,
      // «aventura.WAV» ya es «Aventura.wav».
      setPhase({ kind: 'checking' });
      let taken: boolean;
      try {
        taken = await folders.exists(target.path);
      } catch (error) {
        if (!alive.current) return;
        setPhase({ kind: 'idle' });
        setFailure(failureOf(error));
        focusLater(nameInput);
        return;
      }
      if (!alive.current) return;
      if (taken) {
        setPhase({ kind: 'confirm', target, folder });
        focusLater(keepButton);
        return;
      }
    }
    await write(target, folder);
  }

  async function createFolder() {
    const wanted = folderDraft.trim();
    if (!folders || nav.path === null || wanted === '') return;
    setFailure(null);
    try {
      const made = await folders.makeDir(nav.path, wanted);
      if (!alive.current) return;
      setCreating(false);
      setFolderDraft('');
      nav.go(made);
      focusLater(newFolderButton);
    } catch (error) {
      if (!alive.current) return;
      setFailure(t.newFolderFailed(reasonOf(error)));
    }
  }

  const percent = phase.kind === 'working' ? Math.round(phase.fraction * 100) : 0;
  const formatOptions = request.formats.map((value) => ({ value, label: t.formats[value] }));

  return (
    <>
      <h2 id={titleId} className="text-title font-medium">
        {t.title}
      </h2>
      <div inert={busy} className="mt-4 flex flex-col gap-3">
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3">
          <label htmlFor={ids.name} className="text-ink-soft">
            {t.name}
          </label>
          <div className="flex min-w-0 items-center gap-2">
            <input
              ref={nameInput}
              id={ids.name}
              data-save-name
              type="text"
              value={name}
              maxLength={100}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={ids.extension}
              onChange={(event) => {
                setName(event.target.value);
                setEdited(true);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                void save();
              }}
              className="h-9 min-w-0 flex-1 rounded-control bg-sunken px-3 text-ink transition-colors hover:bg-raised-hover focus:bg-sunken"
            />
            <span id={ids.extension} className="font-medium text-ink-soft">
              .{extension}
            </span>
          </div>
          {formatOptions.length > 1 && (
            <>
              <span className="text-ink-soft">{t.format}</span>
              <Segmented label={t.format} value={format} options={formatOptions} onChange={changeFormat} />
            </>
          )}
          {audio && request.scope && (
            <>
              <span className="text-ink-soft">{t.scope}</span>
              <div className="flex flex-col items-start gap-1">
                <Segmented
                  label={t.scope}
                  value={scope}
                  options={[
                    { value: 'pattern', label: t.scopes.pattern },
                    { value: 'song', label: t.scopes.song, disabled: !request.scope.songAvailable },
                  ]}
                  onChange={changeScope}
                />
                {!request.scope.songAvailable && <p className="text-ink-soft">{t.scopeEmpty}</p>}
              </div>
            </>
          )}
          {audio && (
            <>
              <span className="text-ink-soft">{t.rate}</span>
              <div className="flex flex-col items-start gap-1">
                <Segmented label={t.rate} value={rate} options={rateOptions()} onChange={setRate} />
                <p className="text-ink-soft">{format === 'mp3' ? t.mp3Hint : format === 'ogg' ? t.oggHint : t.wavHint}</p>
              </div>
            </>
          )}
        </div>
        {blocked && <p className="font-medium">{strings.export.nothing}</p>}
        {folders ? (
          <>
            <FolderBrowser
              port={folders}
              places={nav.places}
              path={nav.path}
              view={nav.view}
              format={format}
              onOpen={(path) => nav.go(path)}
              onPickFile={(picked) => {
                setName(picked);
                setEdited(true);
              }}
            />
            <div className="flex items-center gap-2">
              {creating ? (
                <input
                  type="text"
                  aria-label={t.newFolderName}
                  placeholder={t.newFolderName}
                  value={folderDraft}
                  maxLength={100}
                  autoComplete="off"
                  autoFocus
                  onChange={(event) => setFolderDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void createFolder();
                    } else if (event.key === 'Escape') {
                      // Deja de crearla; la ventana sigue abierta.
                      event.preventDefault();
                      event.stopPropagation();
                      setCreating(false);
                      setFolderDraft('');
                      focusLater(newFolderButton);
                    }
                  }}
                  className="h-9 w-64 rounded-control bg-sunken px-3 text-ink transition-colors hover:bg-raised-hover focus:bg-sunken"
                />
              ) : (
                <Button ref={newFolderButton} disabled={nav.path === null} onClick={() => setCreating(true)}>
                  {t.newFolder}
                </Button>
              )}
            </div>
          </>
        ) : (
          <p className="text-ink-soft">{t.web}</p>
        )}
      </div>
      {phase.kind === 'working' && audio && (
        <div
          role="progressbar"
          aria-label={t.progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${percent} %`}
          className="mt-4 h-2 overflow-hidden rounded-control bg-sunken"
        >
          <div className="h-full bg-accent transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      )}
      <p role="alert" className="mt-3 min-h-5 font-medium">
        {failure}
      </p>
      <div data-save-footer className="mt-3 flex items-center justify-end gap-2">
        {phase.kind === 'confirm' ? (
          <div role="group" aria-labelledby={ids.question} className="flex w-full items-center gap-2">
            <p id={ids.question} className="mr-auto font-medium">
              {t.replace(phase.target.fileName, phase.folder === null ? '' : folderName(phase.folder))}
            </p>
            <Button
              ref={keepButton}
              onClick={() => {
                setPhase({ kind: 'idle' });
                focusLater(nameInput);
              }}
            >
              {t.cancel}
            </Button>
            <Button variant="primary" onClick={() => void write(phase.target, phase.folder)}>
              {t.replaceButton}
            </Button>
          </div>
        ) : (
          <>
            <Button ref={cancelButton} onClick={cancel}>
              {t.cancel}
            </Button>
            <Button variant="primary" disabled={blocked || busy || noFolder} onClick={() => void save()}>
              {t.save}
            </Button>
          </>
        )}
      </div>
    </>
  );
}
