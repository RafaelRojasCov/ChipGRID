import { ChevronsUpDown, CircleHelp, Download, Menu as MenuIcon, Pause, Play, Redo2, Repeat, Square, Undo2 } from 'lucide-react';
import { playback, usePlayback } from '../audio/playback';
import { getLocale, LOCALE_NAMES, LOCALES, setLocale, strings, useLocale } from '../i18n';
import { useStudio } from '../song/store';
import type { ScaleKind } from '../song/types';
import { Field } from './components/Field';
import { Button, IconButton } from './components/Button';
import { Logo } from './components/Logo';
import { Menu } from './components/Menu';
import { NumberField } from './components/NumberField';
import { Segmented } from './components/Segmented';
import { Select } from './components/Select';
import { TextField } from './components/TextField';
import { Tooltip } from './components/Tooltip';
import { exportAudio, session } from './appSession';
import { TimeDisplay } from './TimeDisplay';
import { SHORTCUTS } from './keys';
import { runSupportAction } from './support/actions';
import { SupportDialog } from './support/SupportDialog';

const MIN_BPM = 60;
const MAX_BPM = 240;

const METERS = [
  { value: 3 as const, label: '3/4' },
  { value: 4 as const, label: '4/4' },
];
const rootOptions = () => strings.notes.map((label, root) => ({ value: String(root), label }));
const scaleOptions = () =>
  (Object.keys(strings.scales) as ScaleKind[]).map((value) => ({ value, label: strings.scales[value].name }));
const outputOptions = () => [
  { value: 'clean' as const, label: strings.topBar.outputs.clean },
  { value: 'tv' as const, label: strings.topBar.outputs.tv },
];

export function TopBar() {
  useLocale();
  const t = strings.topBar;
  return (
    <header
      aria-label={t.label}
      className="col-span-2 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-line bg-panel px-3"
    >
      <div className="flex min-w-0 items-center gap-3">
        <Logo />
        <FileMenu />
        <HelpMenu />
        <SongTitle />
        <UnsavedDot />
      </div>
      <div className="flex items-center gap-3">
        <Transport />
        <TimeDisplay />
        <SongSettings />
      </div>
      <div className="flex items-center justify-end gap-1">
        <History />
        <Button variant="primary" icon={Download} onClick={() => void exportAudio()}>
          {strings.export.button}
        </Button>
      </div>
    <SupportDialog />
    </header>
  );
}

function HelpMenu() {
  const current = getLocale();
  return (
    <Menu
      icon={CircleHelp}
      label={strings.help.button}
      hint={strings.help.buttonHint}
      items={[
        { label: strings.help.star, onSelect: () => void runSupportAction('star') },
        { label: strings.help.feedback, onSelect: () => void runSupportAction('feedback') },
        { label: strings.help.reportIssue, onSelect: () => void runSupportAction('issue') },
        ...LOCALES.map((locale, index) => ({
          label: locale === current ? strings.help.languageCurrent(LOCALE_NAMES[locale]) : LOCALE_NAMES[locale],
          group: index === 0 ? strings.help.language : undefined,
          checked: locale === current,
          onSelect: () => setLocale(locale),
        })),
      ]}
    />
  );
}

function FileMenu() {
  return (
    <Menu
      icon={MenuIcon}
      label={strings.menu.button}
      hint={strings.menu.buttonHint}
      items={[
        { label: strings.menu.new, onSelect: () => void session.newSong() },
        { label: strings.menu.open, shortcut: SHORTCUTS.open, onSelect: () => void session.open() },
        { label: strings.menu.save, shortcut: SHORTCUTS.save, onSelect: () => void session.save() },
        { label: strings.menu.saveAs, shortcut: SHORTCUTS.saveAs, onSelect: () => void session.saveAs() },
      ]}
    />
  );
}

/** El punto junto al título: la canción tiene cambios que no están en un archivo. */
function UnsavedDot() {
  const dirty = useStudio((s) => s.dirty);
  if (!dirty) return null;
  return (
    <span role="img" aria-label={strings.menu.unsavedDot} title={strings.menu.unsavedDot} className="size-2 shrink-0 rounded-full bg-ink" />
  );
}

function SongTitle() {
  const t = strings.topBar;
  const title = useStudio((s) => s.song.title);
  const edit = useStudio((s) => s.edit);
  return (
    <Tooltip label={t.songTitle} hint={t.songTitleHint}>
      <span className="min-w-0">
        <TextField
          label={t.songTitle}
          value={title}
          onCommit={(next) => edit((song) => void (song.title = next))}
          className="h-8 w-full max-w-52 px-2 text-title font-medium"
        />
      </span>
    </Tooltip>
  );
}

/** Detener lleva su atajo en el nombre: es el único que no es el de siempre (Espacio). */
const withShortcut = (label: string, shortcut: string) => `${label} (${shortcut})`;

function Transport() {
  const t = strings.topBar;
  const { playing, paused, loop } = usePlayback();
  const [label, hint, icon] = playing
    ? ([t.pause, t.pauseHint, Pause] as const)
    : paused
      ? ([t.resume, t.resumeHint, Play] as const)
      : ([t.play, t.playHint, Play] as const);
  const idle = !playing && !paused;
  return (
    <div role="group" aria-label={t.transport} className="flex items-center gap-2">
      <IconButton
        size="lg"
        variant="primary"
        solid
        icon={icon}
        iconKey={playing ? 'pause' : 'play'}
        label={label}
        keyShortcuts="Space"
        hint={hint}
        shortcut={SHORTCUTS.toggle}
        onClick={playback.toggle}
      />
      <IconButton
        solid
        icon={Square}
        label={t.stop}
        accessibleName={withShortcut(t.stop, SHORTCUTS.stop)}
        keyShortcuts="Shift+Space"
        hint={idle ? t.stopIdle : t.stopHint}
        shortcut={SHORTCUTS.stop}
        disabled={idle}
        onClick={playback.stop}
      />
      <IconButton
        icon={Repeat}
        label={t.loop}
        hint={loop ? t.loopOn : t.loopOff}
        pressed={loop}
        onClick={() => playback.setLoop(!loop)}
      />
    </div>
  );
}

function SongSettings() {
  const t = strings.topBar;
  const bpm = useStudio((s) => s.song.bpm);
  const beatsPerBar = useStudio((s) => s.song.beatsPerBar);
  const scale = useStudio((s) => s.song.scale);
  const output = useStudio((s) => s.song.output);
  const { edit, beginGesture, endGesture } = useStudio.getState();
  return (
    <div role="group" aria-label={t.settings} className="flex gap-2.5 rounded-well bg-sunken px-2 pt-1 pb-1.5">
      <Field label={t.tempo} hint={t.tempoHint}>
        <div className="relative">
          <NumberField
            label={t.tempo}
            value={bpm}
            min={MIN_BPM}
            max={MAX_BPM}
            onChange={(next) => edit((song) => void (song.bpm = next))}
            onGestureStart={beginGesture}
            onGestureEnd={endGesture}
            className="w-14"
          />
          <ChevronsUpDown
            size={14}
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-1 -translate-y-1/2 text-ink-soft"
          />
        </div>
      </Field>
      <Field label={t.meter} hint={t.meterHint}>
        <Segmented
          label={t.meter}
          value={beatsPerBar}
          options={METERS}
          onChange={(next) => edit((song) => void (song.beatsPerBar = next))}
        />
      </Field>
      <Field label={t.scale} hint={`${t.scaleHint} ${strings.scales[scale.kind].hint}`}>
        <Select
          label={t.scaleRoot}
          value={String(scale.root)}
          options={rootOptions()}
          onChange={(next) => edit((song) => void (song.scale.root = Number(next)))}
          className="w-14"
        />
        <Select
          label={t.scaleKind}
          value={scale.kind}
          options={scaleOptions()}
          onChange={(next) => edit((song) => void (song.scale.kind = next))}
          className="w-28"
        />
      </Field>
      <Field label={t.output} hint={t.outputHint[output]}>
        <Segmented
          label={t.output}
          value={output}
          options={outputOptions()}
          onChange={(next) => edit((song) => void (song.output = next))}
        />
      </Field>
    </div>
  );
}

function History() {
  const t = strings.topBar;
  const canUndo = useStudio((s) => s.canUndo);
  const canRedo = useStudio((s) => s.canRedo);
  const { undo, redo } = useStudio.getState();
  return (
    <>
      <IconButton icon={Undo2} label={t.undo} shortcut={SHORTCUTS.undo} disabled={!canUndo} onClick={undo} />
      <IconButton icon={Redo2} label={t.redo} shortcut={SHORTCUTS.redo} disabled={!canRedo} onClick={redo} />
    </>
  );
}
