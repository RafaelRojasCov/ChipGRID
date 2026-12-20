import {
  ChevronLeft,
  ChevronRight,
  Download,
  File,
  FileText,
  Folder,
  HardDrive,
  House,
  type LucideIcon,
  Monitor,
  Music,
} from 'lucide-react';
import {
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { getLocale, strings } from '../../i18n';
import { FolderError, type FolderEntry, type FolderListing, type FolderPort, type Place, type PlaceKind } from '../../platform/folders';
import { IconButton } from '../components/Button';
import { baseNameOf } from './fileNames';
import { lastFolders } from './lastFolders';
import type { FolderMemory, SaveFormat } from './saveTypes';

/** Lo que se ve de la carpeta actual. */
export type FolderView =
  | { kind: 'loading' }
  | { kind: 'ready'; listing: FolderListing }
  | { kind: 'error'; message: string };

const SEPARATOR = /[\\/]/;
const COLLATOR = { compare: (a: string, b: string) => new Intl.Collator(getLocale(), { sensitivity: 'base', numeric: true }).compare(a, b) };

/** «ChipGRID» de «/Users/r/Music/ChipGRID». */
export function folderName(path: string): string {
  return path.split(SEPARATOR).filter(Boolean).pop() ?? path;
}

/** Primero las carpetas y luego los archivos, por nombre sin mirar mayúsculas ni acentos; sin ocultos. */
function tidy(listing: FolderListing): FolderListing {
  const entries = listing.entries
    .filter((entry) => !entry.name.startsWith('.'))
    .sort((a, b) => (a.kind === b.kind ? COLLATOR.compare(a.name, b.name) : a.kind === 'dir' ? -1 : 1));
  return { ...listing, entries };
}

const reasonOf = (error: unknown) => (error instanceof Error && error.message ? error.message : strings.file.unknownError);

function listMessage(error: unknown): string {
  if (error instanceof FolderError && error.kind === 'permissionDenied') return strings.save.noPermission;
  return strings.save.listFailed(reasonOf(error));
}

/**
 * Dónde está la ventana y qué hay ahí. Empieza en la última carpeta del tipo; si no hay, en
 * Documentos (canción, paquete) o Música (audio); si esa ya no existe, en Inicio. Una lista que
 * llega después de pedir otra carpeta se tira: solo cuenta la última petición.
 */
export function useFolders(port: FolderPort | null, memory: FolderMemory) {
  const [places, setPlaces] = useState<readonly Place[]>([]);
  const [path, setPath] = useState<string | null>(null);
  const [view, setView] = useState<FolderView>({ kind: 'loading' });
  /** Sube con cada petición: lo que llega de una anterior se ignora. */
  const turn = useRef(0);

  const go = useCallback(
    function go(target: string, fallback?: string): void {
      if (!port) return;
      const mine = ++turn.current;
      setPath(target);
      setView({ kind: 'loading' });
      port.list(target).then(
        (listing) => {
          if (turn.current !== mine) return;
          setPath(listing.path);
          setView({ kind: 'ready', listing: tidy(listing) });
        },
        (error: unknown) => {
          if (turn.current !== mine) return;
          if (fallback !== undefined && fallback !== target && error instanceof FolderError && error.kind === 'notFound') {
            go(fallback);
          } else {
            setView({ kind: 'error', message: listMessage(error) });
          }
        },
      );
    },
    [port],
  );

  useEffect(() => {
    if (!port) return;
    const mine = ++turn.current;
    void (async () => {
      const [found, remembered] = await Promise.all([
        port.places().catch((): Place[] => []),
        lastFolders.get(memory),
      ]);
      if (turn.current !== mine) return;
      setPlaces(found);
      const home = found.find((place) => place.kind === 'home')?.path;
      const usual = found.find((place) => place.kind === (memory === 'audio' ? 'music' : 'documents'))?.path;
      const start = remembered ?? usual ?? home;
      if (start === undefined) setView({ kind: 'error', message: strings.save.noFolder });
      else go(start, home);
    })();
    return () => {
      turn.current += 1;
    };
  }, [port, memory, go]);

  return { places, path, view, go };
}

interface Crumb {
  name: string;
  path: string;
}

function isInside(path: string, base: string): boolean {
  if (path === base) return true;
  if (!path.startsWith(base)) return false;
  return SEPARATOR.test(base.at(-1) ?? '') || SEPARATOR.test(path[base.length] ?? '');
}

/**
 * La ruta en migas: desde el lugar más alto que la contiene (Inicio, un disco) o, si ninguno, desde
 * la raíz. Las carpetas que son un lugar llevan su nombre: «Inicio › Música › ChipGRID».
 */
function crumbsOf(path: string, places: readonly Place[], join: (dir: string, name: string) => string): Crumb[] {
  const named = new Map(places.map((place) => [place.path, place.name]));
  // Inicio antes que el disco que lo contiene: «Inicio › Música», no «Macintosh HD › Users › …».
  const containing = places.filter((place) => isInside(path, place.path));
  const base =
    containing.find((place) => place.kind === 'home') ?? containing.sort((a, b) => a.path.length - b.path.length)[0];
  let root: Crumb;
  if (base) {
    root = { name: base.name, path: base.path };
  } else if (path.startsWith('/')) {
    root = { name: '/', path: '/' };
  } else {
    // Windows: «C:\…».
    const drive = path.split(SEPARATOR)[0] ?? '';
    root = { name: drive, path: `${drive}\\` };
  }
  const crumbs = [root];
  let at = root.path;
  for (const segment of path.slice(root.path.length).split(SEPARATOR).filter(Boolean)) {
    at = join(at, segment);
    crumbs.push({ name: named.get(at) ?? segment, path: at });
  }
  return crumbs;
}

const PLACE_ICONS: Record<PlaceKind, LucideIcon> = {
  home: House,
  desktop: Monitor,
  documents: FileText,
  downloads: Download,
  music: Music,
  volume: HardDrive,
};

interface ListBoxProps<T> {
  label: string;
  items: readonly T[];
  keyOf: (item: T) => string;
  render: (item: T) => ReactNode;
  /** Si no se da, la elegida es la activa: la selección sigue al teclado. */
  isSelected?: (item: T) => boolean;
  isDisabled?: (item: T) => boolean;
  /** Intro, Espacio o un clic. */
  onChoose: (item: T) => void;
  ref?: Ref<HTMLDivElement>;
  className?: string;
}

const PAGE = 10;

/**
 * Lista con flechas (patrón «listbox» de la APG): el foco se queda en la lista y la opción activa se
 * anuncia con aria-activedescendant.
 */
function ListBox<T>({ label, items, keyOf, render, isSelected, isDisabled, onChoose, ref, className = '' }: ListBoxProps<T>) {
  const [active, setActive] = useState(() => Math.max(0, isSelected ? items.findIndex(isSelected) : 0));
  const id = useId();
  const optionId = (index: number) => `${id}-${index}`;
  const current = Math.max(0, Math.min(active, items.length - 1));

  // La elegida cambia por otros caminos (una carpeta de la lista, una miga, subir...): la activa la sigue.
  const selectedIndex = isSelected ? items.findIndex(isSelected) : -1;
  useEffect(() => {
    if (selectedIndex >= 0) setActive(selectedIndex);
  }, [selectedIndex]);

  // La opción activa, siempre a la vista.
  useLayoutEffect(() => {
    document.getElementById(`${id}-${current}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [id, current]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey || items.length === 0) return;
    const last = items.length - 1;
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowDown':
        next = current + 1;
        break;
      case 'ArrowUp':
        next = current - 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      case 'PageDown':
        next = current + PAGE;
        break;
      case 'PageUp':
        next = current - PAGE;
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        onChoose(items[current]!);
        return;
      default:
        return;
    }
    event.preventDefault();
    setActive(Math.max(0, Math.min(last, next)));
  };

  return (
    <div
      ref={ref}
      role="listbox"
      aria-label={label}
      tabIndex={0}
      aria-activedescendant={items.length > 0 ? optionId(current) : undefined}
      onKeyDown={onKeyDown}
      className={`group overflow-y-auto p-1 ${className}`}
    >
      {items.map((item, index) => {
        const selected = isSelected ? isSelected(item) : index === current;
        return (
          <div
            key={keyOf(item)}
            id={optionId(index)}
            role="option"
            aria-selected={selected}
            aria-disabled={isDisabled?.(item) || undefined}
            data-active={index === current || undefined}
            onClick={(event) => {
              // Safari no da el foco con el clic: sin él, el teclado no seguiría en la lista.
              (event.currentTarget.parentElement as HTMLElement).focus();
              setActive(index);
              onChoose(item);
            }}
            className={`flex h-8 cursor-default items-center gap-2 rounded-control px-2 transition-colors hover:bg-raised-hover group-focus-visible:data-active:outline-2 group-focus-visible:data-active:-outline-offset-2 group-focus-visible:data-active:outline-focus ${
              isSelected
                ? 'aria-selected:bg-raised aria-selected:text-ink aria-selected:inset-ring aria-selected:inset-ring-edge'
                : // La selección sigue al teclado: solo se marca con la lista en uso.
                  'group-focus-visible:data-active:bg-raised'
            }`}
          >
            {render(item)}
          </div>
        );
      })}
    </div>
  );
}

interface FolderBrowserProps {
  port: FolderPort;
  places: readonly Place[];
  /** La carpeta actual (la pedida, aunque aún se esté leyendo); null antes de saber cuál. */
  path: string | null;
  view: FolderView;
  /** El formato elegido: un archivo suyo pulsado copia su nombre. */
  format: SaveFormat;
  onOpen: (path: string) => void;
  /** Se pulsó un archivo del formato: su nombre sin la extensión. */
  onPickFile: (name: string) => void;
}

/** Lugares a la izquierda; a la derecha, la ruta en migas y lo que hay en la carpeta. */
export function FolderBrowser({ port, places, path, view, format, onOpen, onPickFile }: FolderBrowserProps) {
  const area = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const message = useRef<HTMLDivElement>(null);
  /** Se navegó desde la lista: al llegar la carpeta nueva, el foco vuelve a ella. */
  const refocus = useRef(false);

  const crumbs = path === null ? [] : crumbsOf(path, places, port.join);
  const parent = view.kind === 'ready' ? view.listing.parent : (crumbs.at(-2)?.path ?? null);
  const entries = view.kind === 'ready' ? view.listing.entries : [];

  useEffect(() => {
    if (view.kind === 'loading' || !refocus.current) return;
    refocus.current = false;
    (list.current ?? message.current)?.focus();
  }, [view]);

  const fromList = (target: EventTarget) => area.current?.contains(target as Node) ?? false;

  const up = (byList = false) => {
    if (parent === null) return;
    refocus.current = byList;
    onOpen(parent);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const wantsUp = event.key === 'Backspace' || (event.key === 'ArrowUp' && (event.metaKey || event.ctrlKey));
    if (!wantsUp || event.defaultPrevented) return;
    event.preventDefault();
    up(fromList(event.target));
  };

  const choose = (entry: FolderEntry) => {
    if (path === null) return;
    if (entry.kind === 'dir') {
      refocus.current = true;
      onOpen(port.join(path, entry.name));
      return;
    }
    const name = baseNameOf(entry.name, format);
    if (name !== null) onPickFile(name);
  };

  const text =
    view.kind === 'loading' ? strings.save.loading : view.kind === 'error' ? view.message : entries.length === 0 ? strings.save.empty : null;

  return (
    <div onKeyDown={onKeyDown} className={`grid h-80 gap-3 ${places.length > 0 ? 'grid-cols-[11rem_1fr]' : ''}`}>
      {places.length > 0 && (
        <ListBox
          label={strings.save.places}
          items={places}
          keyOf={(place) => place.path}
          isSelected={(place) => place.path === path}
          onChoose={(place) => onOpen(place.path)}
          render={(place) => {
            const Icon = PLACE_ICONS[place.kind];
            return (
              <>
                <Icon size={16} aria-hidden className="shrink-0 text-ink-soft" />
                <span className="truncate">{place.name}</span>
              </>
            );
          }}
          className="rounded-well bg-sunken"
        />
      )}
      <div className="flex min-w-0 flex-col rounded-well bg-sunken">
        <div className="flex min-w-0 items-center gap-1 border-b border-line p-1">
          <IconButton icon={ChevronLeft} label={strings.save.up} size="sm" disabled={parent === null} onClick={() => up()} />
          <nav aria-label={strings.save.path} className="min-w-0 overflow-x-auto">
            <ol className="flex items-center whitespace-nowrap">
              {crumbs.map((crumb, index) => {
                const last = index === crumbs.length - 1;
                return (
                  <li key={crumb.path} className="flex items-center">
                    {index > 0 && <ChevronRight size={14} aria-hidden className="shrink-0 text-ink-soft" />}
                    <button
                      type="button"
                      aria-current={last ? 'location' : undefined}
                      onClick={() => onOpen(crumb.path)}
                      className={`h-6 rounded-control px-1.5 transition-colors hover:bg-raised-hover ${
                        last ? 'font-medium text-ink' : 'text-ink-soft hover:text-ink'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>
        <div ref={area} className="min-h-0 flex-1">
          {text === null ? (
            <ListBox
              key={path}
              ref={list}
              label={strings.save.contents}
              items={entries}
              keyOf={(entry) => `${entry.kind}:${entry.name}`}
              isDisabled={(entry) => entry.kind === 'file'}
              onChoose={choose}
              render={(entry) => {
                const Icon = entry.kind === 'dir' ? Folder : File;
                return (
                  <>
                    <Icon size={16} aria-hidden className="shrink-0 text-ink-soft" />
                    <span className={`truncate ${entry.kind === 'file' ? 'text-ink-soft' : ''}`}>{entry.name}</span>
                  </>
                );
              }}
              className="h-full"
            />
          ) : (
            <div
              ref={message}
              tabIndex={-1}
              role={view.kind === 'error' ? 'alert' : 'status'}
              className="p-3 text-ink-soft"
            >
              {text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
