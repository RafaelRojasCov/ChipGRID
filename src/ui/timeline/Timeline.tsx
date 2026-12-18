import { ChevronDown, ChevronRight, ChevronLeft, Copy, ListPlus, Minus, Plus, Repeat2, Trash2, Replace } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { playback } from '../../audio/playback';
import { usePlayMode, setPlayMode } from '../../audio/playMode';
import { strings, useLocale } from '../../i18n';
import { addClip, duplicateClip, moveClip, removeClip, setClipPattern, setClipRepeat, songTicks } from '../../song/arrangement';
import { useStudio } from '../../song/store';
import { MAX_CLIP_REPEAT, MAX_CLIPS } from '../../song/types';
import { Button, IconButton } from '../components/Button';
import { Menu } from '../components/Menu';
import { NumberField } from '../components/NumberField';
import { Segmented } from '../components/Segmented';
import { Tooltip } from '../components/Tooltip';
import { type Block, dropIndex, layoutBlocks, patternColor, songLength, tickToX, trackWidth } from './layout';

const DRAG_THRESHOLD = 4;

interface TimelineProps {
  /**
   * Playhead position in song ticks while the song plays; `null` hides it. When omitted, the
   * timeline follows `playback.onFrame` (its `tick` is read as a song tick in song mode).
   */
  songPositionTicks?: number | null;
}

/** The song timeline: patterns in play order, with the mode switch (pattern | song). */
export function Timeline({ songPositionTicks }: TimelineProps) {
  useLocale();
  const t = strings.timeline;
  const song = useStudio((s) => s.song);
  const selectedPatternId = useStudio((s) => s.selectedPatternId);
  const { edit, selectPattern, beginGesture, endGesture } = useStudio.getState();
  const mode = usePlayMode();
  const [open, setOpen] = useState(true);
  const [clipId, setClipId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [drag, setDrag] = useState<{ clipId: string; dx: number; target: number } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ clipId: string; x: number; active: boolean } | null>(null);
  const justDragged = useRef(false);

  const { patterns, arrangement, beatsPerBar } = song;
  const blocks = useMemo(() => layoutBlocks({ arrangement, patterns, beatsPerBar }), [arrangement, patterns, beatsPerBar]);
  const total = songTicks(song);
  const length = songLength(total, song.bpm, beatsPerBar);
  const empty = arrangement.length === 0;
  const full = arrangement.length >= MAX_CLIPS;
  const nameOf = (patternId: string) => patterns.find((p) => p.id === patternId)?.name ?? t.missing;
  const selected = arrangement.find((c) => c.id === clipId) ?? null;
  const selectedIndex = selected ? arrangement.indexOf(selected) : -1;

  // Song mode makes no sense without clips.
  useEffect(() => {
    if (empty && mode === 'song') setPlayMode('pattern');
  }, [empty, mode]);

  const focusClip = (id: string) =>
    requestAnimationFrame(() => track.current?.querySelector<HTMLElement>(`[data-clip="${id}"]`)?.focus());

  const selectClip = (id: string, patternId: string) => {
    setClipId(id);
    if (patterns.some((p) => p.id === patternId)) selectPattern(patternId);
  };

  const add = (patternId: string) => {
    let id: string | null = null;
    edit((draft) => void (id = addClip(draft, patternId)));
    if (!id) return;
    setClipId(id);
    setStatus(t.added(nameOf(patternId)));
    requestAnimationFrame(() =>
      track.current?.querySelector(`[data-clip="${id}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }),
    );
  };
  const remove = (id: string) => {
    const index = arrangement.findIndex((c) => c.id === id);
    const clip = arrangement[index];
    if (!clip) return;
    edit((draft) => removeClip(draft, id));
    setStatus(t.removed(nameOf(clip.patternId)));
    const next = arrangement[index + 1] ?? arrangement[index - 1];
    setClipId(next?.id ?? null);
    if (next) focusClip(next.id);
  };
  const move = (id: string, to: number) => {
    const clip = arrangement.find((c) => c.id === id);
    if (!clip) return;
    const target = Math.min(arrangement.length - 1, Math.max(0, to));
    edit((draft) => moveClip(draft, id, target));
    setStatus(t.moved(nameOf(clip.patternId), target + 1));
  };
  const repeat = (id: string, value: number) => {
    const clip = arrangement.find((c) => c.id === id);
    if (!clip) return;
    edit((draft) => setClipRepeat(draft, id, value));
    setStatus(t.repeated(nameOf(clip.patternId), Math.min(MAX_CLIP_REPEAT, Math.max(1, Math.round(value)))));
  };
  const duplicate = (id: string) => {
    let copy: string | null = null;
    edit((draft) => void (copy = duplicateClip(draft, id)));
    if (!copy) return;
    setClipId(copy);
    setStatus(t.duplicated(nameOf(arrangement.find((c) => c.id === id)!.patternId)));
  };
  const change = (id: string, patternId: string) => {
    edit((draft) => setClipPattern(draft, id, patternId));
    selectPattern(patternId);
    setStatus(t.changed(nameOf(patternId)));
  };

  const onBlockKey = (event: KeyboardEvent, block: Block) => {
    if (event.metaKey || event.ctrlKey) return;
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      if (event.altKey) {
        move(block.clipId, block.index + step);
        focusClip(block.clipId);
        return;
      }
      const next = blocks[block.index + step];
      if (next) {
        selectClip(next.clipId, next.patternId);
        focusClip(next.clipId);
      }
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const next = event.key === 'Home' ? blocks[0] : blocks.at(-1);
      if (next) {
        selectClip(next.clipId, next.patternId);
        focusClip(next.clipId);
      }
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      remove(block.clipId);
    }
  };

  const trackX = (event: PointerEvent) => event.clientX - (track.current?.getBoundingClientRect().left ?? 0);
  const onPointerDown = (event: PointerEvent, block: Block) => {
    if (event.button !== 0) return;
    dragStart.current = { clipId: block.clipId, x: event.clientX, active: false };
  };
  const onPointerMove = (event: PointerEvent, block: Block) => {
    const start = dragStart.current;
    if (!start || start.clipId !== block.clipId) return;
    const dx = event.clientX - start.x;
    if (!start.active) {
      if (Math.abs(dx) < DRAG_THRESHOLD) return;
      start.active = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    setDrag({ clipId: block.clipId, dx, target: dropIndex(blocks, block.index, trackX(event)) });
  };
  const onPointerUp = (event: PointerEvent, block: Block) => {
    const start = dragStart.current;
    dragStart.current = null;
    if (!start?.active) return;
    justDragged.current = true;
    setDrag(null);
    const target = dropIndex(blocks, block.index, trackX(event));
    selectClip(block.clipId, block.patternId);
    if (target !== block.index) move(block.clipId, target);
  };

  const addItems = patterns.map((p) => ({ label: p.name, onSelect: () => add(p.id) }));
  const changeItems = patterns.map((p) => ({
    label: p.name,
    checked: p.id === selected?.patternId,
    onSelect: () => change(selected!.id, p.id),
  }));

  return (
    <section aria-label={t.area} className="shrink-0 border-b border-line bg-panel">
      <div className="flex h-10 items-center gap-3 px-4">
        <IconButton
          size="sm"
          icon={open ? ChevronDown : ChevronRight}
          label={open ? t.collapse : t.expand}
          pressed={open}
          onClick={() => setOpen(!open)}
        />
        <span className="font-medium">{t.title}</span>
        <Tooltip label={t.mode} hint={empty ? t.songDisabledHint : t.modeHint}>
          <div>
            <Segmented
              label={t.mode}
              value={mode}
              options={[
                { value: 'pattern', label: t.modePattern },
                { value: 'song', label: t.modeSong },
              ]}
              onChange={(next) => {
                if (next === 'song' && empty) return;
                setPlayMode(next);
              }}
            />
          </div>
        </Tooltip>
        {empty && <span className="text-ink-soft">{t.songDisabledHint}</span>}
        <span className="ml-auto text-ink-soft tabular-nums">{!empty && t.total(length.bars, length.time)}</span>
        <Menu icon={ListPlus} label={t.addPattern} hint={full ? t.full : t.addPatternHint} items={full ? [] : addItems} />
      </div>

      {open &&
        (empty ? (
          <div className="flex items-center gap-3 px-4 pb-3">
            <span className="text-ink-soft">{t.empty}</span>
            <Button icon={Plus} onClick={() => add(selectedPatternId)}>
              {t.addCurrent}
            </Button>
          </div>
        ) : (
          <div className="px-4 pb-3">
            <div className="overflow-x-auto pb-1 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]">
              <div className="relative" style={{ width: trackWidth(blocks) }}>
                <div aria-label={t.ruler} role="presentation" className="relative h-4 text-label text-ink-soft tabular-nums">
                  {blocks.map((b) => (
                    <span key={b.clipId} aria-hidden className="absolute top-0 border-l border-line pl-1" style={{ left: b.left }}>
                      {b.startBar}
                    </span>
                  ))}
                </div>
                <div
                  ref={track}
                  role="listbox"
                  aria-label={t.clips}
                  aria-orientation="horizontal"
                  className="relative h-10"
                >
                  {blocks.map((b) => {
                    const clip = arrangement[b.index]!;
                    const isSelected = clip.id === clipId;
                    const dragging = drag?.clipId === clip.id;
                    const sameAsEditor = clip.patternId === selectedPatternId;
                    const active = isSelected || (clipId === null && b.index === 0);
                    return (
                      <button
                        key={clip.id}
                        type="button"
                        role="option"
                        data-clip={clip.id}
                        aria-selected={isSelected}
                        aria-label={t.clipLabel(nameOf(clip.patternId), clip.repeat, b.index + 1, blocks.length)}
                        tabIndex={active ? 0 : -1}
                        onClick={() => {
                          if (justDragged.current) {
                            justDragged.current = false;
                            return;
                          }
                          selectClip(clip.id, clip.patternId);
                        }}
                        onKeyDown={(event) => onBlockKey(event, b)}
                        onPointerDown={(event) => onPointerDown(event, b)}
                        onPointerMove={(event) => onPointerMove(event, b)}
                        onPointerUp={(event) => onPointerUp(event, b)}
                        onPointerCancel={() => {
                          dragStart.current = null;
                          setDrag(null);
                        }}
                        className={`absolute inset-y-0 flex touch-none items-center justify-between gap-1 overflow-hidden rounded-well px-2 text-on-color ${
                          sameAsEditor ? 'outline-2 -outline-offset-2 outline-ink' : ''
                        } ${dragging ? 'z-10 cursor-grabbing opacity-80 shadow-lg' : 'cursor-grab'}`}
                        style={{
                          left: b.left,
                          width: b.width,
                          backgroundColor: patternColor(patterns, clip.patternId),
                          transform: dragging ? `translateX(${drag.dx}px)` : undefined,
                        }}
                      >
                        <span className="truncate font-medium">{nameOf(clip.patternId)}</span>
                        <span className="shrink-0 tabular-nums">×{clip.repeat}</span>
                      </button>
                    );
                  })}
                  {drag && <DropMark blocks={blocks} drag={drag} />}
                  <SongPlayhead blocks={blocks} mode={mode} position={songPositionTicks} />
                </div>
              </div>
            </div>

            <div className="mt-2 flex h-8 items-center gap-1" role="group" aria-label={selected ? nameOf(selected.patternId) : t.clips}>
              {selected ? (
                <>
                  <Repeat2 size={16} aria-hidden className="mr-1 text-ink-soft" />
                  <IconButton
                    size="sm"
                    icon={Minus}
                    label={t.fewerRepeats}
                    disabled={selected.repeat <= 1}
                    onClick={() => repeat(selected.id, selected.repeat - 1)}
                  />
                  <NumberField
                    label={t.repeat}
                    value={selected.repeat}
                    min={1}
                    max={MAX_CLIP_REPEAT}
                    pixelsPerUnit={8}
                    onChange={(value) => repeat(selected.id, value)}
                    onGestureStart={beginGesture}
                    onGestureEnd={endGesture}
                    className="w-9 text-center"
                  />
                  <IconButton
                    size="sm"
                    icon={Plus}
                    label={t.moreRepeats}
                    disabled={selected.repeat >= MAX_CLIP_REPEAT}
                    onClick={() => repeat(selected.id, selected.repeat + 1)}
                  />
                  <span className="mx-2 h-4 w-px bg-line" aria-hidden />
                  <IconButton
                    icon={ChevronLeft}
                    label={t.moveLeft}
                    hint={t.moveHint}
                    disabled={selectedIndex <= 0}
                    onClick={() => move(selected.id, selectedIndex - 1)}
                  />
                  <IconButton
                    icon={ChevronRight}
                    label={t.moveRight}
                    hint={t.moveHint}
                    disabled={selectedIndex >= arrangement.length - 1}
                    onClick={() => move(selected.id, selectedIndex + 1)}
                  />
                  <IconButton icon={Copy} label={t.duplicate} disabled={full} hint={full ? t.full : undefined} onClick={() => duplicate(selected.id)} />
                  <Menu icon={Replace} label={t.changePattern} items={changeItems} />
                  <IconButton icon={Trash2} label={t.remove} hint={t.removeHint} onClick={() => remove(selected.id)} />
                </>
              ) : (
                <span className="text-ink-soft">{t.selectClip}</span>
              )}
            </div>
          </div>
        ))}
      <div role="status" aria-live="polite" className="sr-only">
        {status}
      </div>
    </section>
  );
}

function DropMark({ blocks, drag }: { blocks: readonly Block[]; drag: { clipId: string; target: number } }) {
  const others = blocks.filter((b) => b.clipId !== drag.clipId);
  const before = others[drag.target];
  const x = before ? before.left - 1 : (others.at(-1)?.left ?? 0) + (others.at(-1)?.width ?? 0) + 1;
  return <div aria-hidden className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-ink" style={{ left: x }} />;
}

/** Line over the blocks while the song plays; moved without going through React. */
function SongPlayhead({ blocks, mode, position }: { blocks: readonly Block[]; mode: string; position?: number | null }) {
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const paint = (tick: number | null) => {
      const element = line.current;
      if (!element) return;
      element.style.visibility = tick === null ? 'hidden' : 'visible';
      if (tick !== null) element.style.transform = `translateX(${tickToX(blocks, tick)}px)`;
    };
    if (mode !== 'song') {
      paint(null);
      return;
    }
    if (position !== undefined) {
      paint(position);
      return;
    }
    // In song mode the transport tick is a song tick. Optional calls: tests may mock playback.
    const off = playback.onFrame?.((frame) => paint(frame.playing || frame.paused ? frame.tick : null));
    // A seek shows at once, without waiting for the engine's next frame.
    const offSeek = playback.onSeek?.((tick) => {
      const { playing, paused } = playback.store.getState();
      paint(playing || paused ? tick : null);
    });
    paint(null);
    return () => {
      off?.();
      offSeek?.();
    };
  }, [blocks, mode, position]);
  return (
    <div
      ref={line}
      data-song-playhead
      aria-hidden
      className="pointer-events-none invisible absolute inset-y-0 left-0 z-5 w-0.5 bg-ink will-change-transform"
    />
  );
}
