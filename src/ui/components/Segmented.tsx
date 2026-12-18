import type { KeyboardEvent } from 'react';
import { ON } from './Button';

interface SegmentedProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  onChange: (value: T) => void;
}

/** Dos o tres opciones a la vista; se elige una. */
export function Segmented<T extends string | number>({ label, value, options, onChange }: SegmentedProps<T>) {
  const move = (event: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const current = options.findIndex((option) => option.value === value);
    let next = current;
    // Skips disabled options; stays put if every other one is disabled.
    for (let i = 1; i <= options.length; i++) {
      const candidate = (current + step * i + options.length * i) % options.length;
      if (!options[candidate]!.disabled) {
        next = candidate;
        break;
      }
    }
    onChange(options[next]!.value);
    (event.currentTarget.children[next] as HTMLElement).focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={move} className="flex">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={option.disabled}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={`h-6 rounded-control px-2 font-medium transition-colors ${
              on ? ON : 'text-ink-soft hover:bg-raised-hover hover:text-ink disabled:opacity-50 disabled:hover:bg-transparent'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
