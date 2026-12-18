import { Dices, Wand2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { strings, useLocale } from '../../i18n';
import { generatePattern, MOODS, type Mood, newSeed, suggestSettings } from '../../song/generate';
import { useStudio } from '../../song/store';
import { Button, IconButton } from '../components/Button';
import { NumberField } from '../components/NumberField';
import { Select } from '../components/Select';
import { Switch } from '../components/Switch';
import { Tooltip } from '../components/Tooltip';
import { commitEdits } from '../commitEdits';

const MAX_SEED = 999_999;

/** The toolbar button plus the modal dialog it opens. */
export function GeneratorButton() {
  useLocale();
  const t = strings.generator;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Tooltip label={t.open} hint={t.openHint}>
        <button
          ref={trigger}
          type="button"
          aria-label={t.open}
          onClick={() => {
            commitEdits();
            setOpen(true);
          }}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-control text-ink-soft transition-colors hover:bg-raised-hover hover:text-ink"
        >
          <Wand2 size={18} aria-hidden />
        </button>
      </Tooltip>
      <GeneratorDialog
        open={open}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus();
        }}
      />
    </>
  );
}

export function GeneratorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  useLocale();
  const t = strings.generator;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const tracks = useStudio((s) => s.song.tracks);
  const patternId = useStudio((s) => s.selectedPatternId);
  const pattern = useStudio((s) => s.song.patterns.find((p) => p.id === s.selectedPatternId));
  const [mood, setMood] = useState<Mood>('adventure');
  const [seed, setSeed] = useState(newSeed);
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set());
  const [settings, setSettings] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      setStatus('');
    } else if (!open && element.open) element.close();
  }, [open]);

  const replaced = tracks.filter(
    (track) => !keep.has(track.id) && pattern?.notes.some((note) => note.trackId === track.id),
  ).length;

  const toggle = (id: string) =>
    setKeep((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const generate = () => {
    commitEdits();
    const used = seed;
    try {
      useStudio.getState().edit((song) => {
        const target = song.patterns.find((p) => p.id === patternId);
        if (!target) return;
        generatePattern(song, target, { seed: used, mood, locked: keep });
        if (settings) {
          const suggested = suggestSettings(mood, used);
          song.bpm = suggested.bpm;
          song.scale = suggested.scale;
        }
      });
      setStatus(t.done(used));
      // The next press is a new variation.
      setSeed(newSeed());
    } catch {
      setStatus(t.failed);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[30rem] max-w-[90vw] rounded-well border border-edge bg-panel p-6 text-ink backdrop:bg-sunken/70"
    >
      {open && (
        <>
          <h2 id={titleId} className="text-title font-medium">
            {t.title}
          </h2>
          <div className="mt-4 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <span className="w-20 text-ink-soft">{t.mood}</span>
              <Select
                label={t.mood}
                value={mood}
                options={MOODS.map((value) => ({ value, label: t.moods[value] }))}
                onChange={setMood}
                className="w-48"
              />
            </div>
            <p className="-mt-2 text-label text-ink-soft">{t.moodHint}</p>
            <div className="flex items-center gap-3">
              <span className="w-20 text-ink-soft">{t.seed}</span>
              <Tooltip label={t.seed} hint={t.seedHint}>
                <NumberField label={t.seed} value={seed} min={0} max={MAX_SEED} onChange={setSeed} className="w-20 text-center" />
              </Tooltip>
              <IconButton icon={Dices} label={t.roll} onClick={() => setSeed(newSeed())} />
            </div>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-ink-soft">{t.keep}</legend>
              {tracks.map((track) => (
                <label key={track.id} className="flex h-7 items-center gap-2 px-1">
                  <input
                    type="checkbox"
                    aria-label={t.keepTrack(track.name)}
                    checked={keep.has(track.id)}
                    onChange={() => toggle(track.id)}
                  />
                  <span className="truncate">{track.name}</span>
                </label>
              ))}
            </fieldset>
            <Switch label={t.applySettings} hint={t.applySettingsHint} checked={settings} onChange={setSettings} />
            {replaced > 0 && <p className="text-label text-ink-soft">{t.replaces(replaced)}</p>}
            <p role="status" aria-live="polite" className="min-h-5 text-label text-ink-soft">
              {status}
            </p>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="primary" onClick={generate}>
              {t.generate}
            </Button>
            <Button onClick={onClose}>{t.close}</Button>
          </div>
        </>
      )}
    </dialog>
  );
}
