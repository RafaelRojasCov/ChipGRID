import { Headphones, VolumeX } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useRef } from 'react';
import { strings, useLocale } from '../../i18n';
import { useStudio } from '../../song/store';
import type { Song, Track } from '../../song/types';
import { IconButton } from '../components/Button';
import { KindGlyph } from '../components/KindGlyph';
import { NumberField } from '../components/NumberField';
import { useEditGesture } from '../editGesture';
import { trackColor } from '../kinds';
import { percentFromKey, percentFromY } from './fader';

interface FaderProps {
  label: string;
  value: number;
  color: string;
  /** Applies the value to the song; runs inside a gesture, so a whole drag is one undo step. */
  apply: (song: Song, value: number) => void;
}

/** Vertical fader with a numeric field under it. */
function Fader({ label, value, color, apply }: FaderProps) {
  const t = strings.mixer;
  const gesture = useEditGesture('pattern', () => {});
  const rail = useRef<HTMLDivElement>(null);

  const set = (next: number) => {
    if (!gesture.active()) gesture.begin();
    gesture.edit((song) => apply(song, next));
  };
  const fromPointer = (event: PointerEvent) => {
    const box = rail.current!.getBoundingClientRect();
    set(percentFromY(event.clientY, box.top, box.height));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const next = percentFromKey(event.key, event.shiftKey, value);
    if (next === null) return;
    event.preventDefault();
    if (next === value) return;
    gesture.begin();
    gesture.edit((song) => apply(song, next));
    gesture.end();
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        ref={rail}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={t.valueText(value)}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          event.currentTarget.focus();
          gesture.begin();
          fromPointer(event);
        }}
        onPointerMove={(event) => {
          if (gesture.active() && event.buttons) fromPointer(event);
        }}
        onPointerUp={() => gesture.end()}
        onPointerCancel={() => gesture.end()}
        className="relative h-32 w-8 cursor-pointer rounded-sm bg-sunken"
      >
        <div className="absolute inset-x-0 bottom-0 rounded-sm opacity-60" style={{ height: `${value}%`, background: color }} />
        <div className="absolute inset-x-0 h-1.5 -translate-y-1/2 rounded-sm bg-ink" style={{ top: `${100 - value}%` }} />
      </div>
      <NumberField
        label={t.percent(label)}
        value={value}
        min={0}
        max={100}
        onChange={set}
        onGestureStart={() => gesture.begin()}
        onGestureEnd={() => gesture.end()}
        className="w-12 text-center"
      />
    </div>
  );
}

function ChannelStrip({ track, tracks }: { track: Track; tracks: readonly Track[] }) {
  const t = strings.mixer;
  const edit = useStudio((s) => s.edit);
  const color = trackColor(tracks, track.id);
  const flip = (key: 'muted' | 'solo') =>
    edit((song) => {
      const found = song.tracks.find((other) => other.id === track.id)!;
      found[key] = !found[key];
    });
  return (
    <div role="group" aria-label={track.name} className="flex w-20 shrink-0 flex-col items-center gap-2 px-1">
      <div className="flex max-w-full items-center gap-1">
        <KindGlyph kind={track.kind} color={color} />
        <span className="truncate text-sm">{track.name}</span>
      </div>
      <div className="flex gap-1">
        <IconButton size="sm" icon={VolumeX} label={t.mute(track.name)} hint={t.muteHint} pressed={track.muted} onClick={() => flip('muted')} />
        <IconButton size="sm" icon={Headphones} label={t.solo(track.name)} hint={t.soloHint} pressed={track.solo} onClick={() => flip('solo')} />
      </div>
      <Fader
        label={t.volume(track.name)}
        value={track.volume}
        color={color}
        apply={(song, value) => {
          const found = song.tracks.find((other) => other.id === track.id);
          if (found) found.volume = value;
        }}
      />
    </div>
  );
}

/** One channel strip per track, plus the master strip at the right. */
export function Mixer() {
  useLocale();
  const t = strings.mixer;
  const tracks = useStudio((s) => s.song.tracks);
  const master = useStudio((s) => s.song.masterVolume);
  return (
    <div role="group" aria-label={t.label} className="flex h-full items-start gap-2 overflow-x-auto px-4 py-3">
      {tracks.map((track) => (
        <ChannelStrip key={track.id} track={track} tracks={tracks} />
      ))}
      <span className="flex-1" />
      <div role="group" aria-label={t.master} title={t.masterHint} className="flex w-20 shrink-0 flex-col items-center gap-2 border-l border-line px-1 pl-3">
        <span className="text-sm font-medium">{t.master}</span>
        <div className="h-7" />
        <Fader
          label={t.volume(t.master)}
          value={master}
          color="var(--color-ink-soft)"
          apply={(song, value) => {
            song.masterVolume = value;
          }}
        />
      </div>
    </div>
  );
}
