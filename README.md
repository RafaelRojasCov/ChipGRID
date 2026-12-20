<div align="center">

<img src="docs/assets/logo.svg" alt="ChipGRID logo" width="96" height="96">

# ChipGRID

ChipGRID — Game-audio Retro Instrument Designer (formerly Pulso8)

**An 8-bit music studio for retro game makers.**

Compose with patterns and a piano roll, powered by a real NES-style sound engine.<br>
Export seamless WAV loops, ready for Unity, Godot or the web.

[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0--or--later-6ee7b7.svg)](LICENSE)
![Engine: Rust](https://img.shields.io/badge/engine-Rust%20%2B%20WebAssembly-5bb8f0.svg)
![App: Tauri 2](https://img.shields.io/badge/desktop-Tauri%202-c4a1f5.svg)
![Status: early](https://img.shields.io/badge/status-early-fbbf24.svg)

**English** · [Español](README.es.md)

[Website](https://chipgrid.app/) · [Quick start](#quick-start) · [Sound packs](docs/paquetes-de-sonidos.md) · [Report a bug](https://github.com/RafaelRojasCov/ChipGRID/issues)

<img src="docs/assets/screenshot.webp" alt="The ChipGRID window: pattern grid above a piano roll" width="900">

</div>

> [!NOTE]
> The app ships in **English and Spanish**. It follows the browser or system language by default; switch at any time from **the menu (top left) → Help → Language**.

## Why ChipGRID

Most chiptune tools either play samples that imitate a console or expose every register of a chip. ChipGRID sits in between: its own audio engine models the NES sound chip (2A03), so it sounds like the hardware, while the interface stays about writing music, not about registers.

- **A real chip model**, not samples: two pulse channels, triangle, noise and DPCM, with 60 Hz envelope sequences.
- **Made for games**: export a loop with the loop point marked in the WAV (`smpl` chunk) and joined without a click.
- **Runs anywhere**: the same app works in the browser and as a desktop app.
- **Shareable sounds**: sound packs are plain data, never code.

## Features

- Rust audio engine compiled to WebAssembly, with no external dependencies.
- Five fixed tracks (melody, harmony, bass, noise, samples), one note at a time each, like the hardware.
- Patterns of 1 to 16 bars, 3/4 or 4/4, 60 to 240 BPM, with scale hints on the piano roll.
- Step grid and piano roll with per-note velocity, zoom, and mouse or keyboard editing.
- Per-track volume, applied identically when playing, previewing and exporting.
- Library of original sounds (leads, basses, arpeggios, drums, effects) and a **sound creator** for your own.
- Sound packs (`.chipgridpack`): validated on install, persisted, and embedded in songs so they sound the same without the pack. See [the format](docs/paquetes-de-sonidos.md).
- "Clean" or "TV" output (less bass, like an old television).
- Undo and redo up to 200 steps, autosave, and `.chipgrid` song files.
- Export as 16-bit WAV (44.1 or 48 kHz, with loop point), 192 kbps MP3 or OGG Vorbis, for the selected pattern or the whole song. For a game loop, prefer WAV: MP3 adds a tiny leading silence.
- Full songs: a timeline of patterns (repeats, reorder, play the whole song) and a mixer with per-track faders and a master volume.
- A rule-based **music generator** (wand button next to the patterns): pick a mood and a seed, lock the tracks you want to keep; each result is one undo step.
- Desktop app for macOS with native menu and a save prompt on close.
- Bilingual interface (English and Spanish), following the system language or chosen from the menu → Help → Language.
- Accessible: full keyboard support, visible focus, reduced motion, checked with axe.

### Not yet

- Windows and Linux builds (never opened or listened to there).
- Custom samples and a free-form mode.
- Installers and a hosted web version.
- Listening tests in a real game engine.

## Quick start

Requirements: [Node](https://nodejs.org) 22, [pnpm](https://pnpm.io) 9 and stable [Rust](https://rustup.rs) with the WebAssembly target.

```sh
rustup target add wasm32-unknown-unknown
git clone https://github.com/RafaelRojasCov/ChipGRID.git
cd ChipGRID
pnpm install
pnpm dev
```

This builds the engine and serves the app at <http://localhost:1420>. It opens with "Bosque", a demo song: press <kbd>Space</kbd> to play.

For the desktop app in development:

```sh
pnpm tauri dev
```

Try the example song and sound pack from [`examples/`](examples/) with **Open** and the sound library.

## Building

```sh
pnpm build                          # web app in dist/
pnpm tauri build --bundles app      # macOS app in target/release/bundle/macos/
```

`pnpm build` compiles the engine to WebAssembly first and type-checks.

## Testing

```sh
cargo test --workspace                                      # engine
cargo clippy --workspace --all-targets -- -D warnings
pnpm test                                                   # unit and component tests (Vitest)
pnpm e2e                                                    # Chromium and WebKit (Playwright)
```

End-to-end tests cover the full flow (open, play, make a loop, undo, save, reopen, export with audio and WAV checks), the save dialog, keyboard use, axe accessibility, focus, reduced motion and engine performance. If browsers are missing: `pnpm exec playwright install chromium webkit`. Results go to `e2e-results/`.

## Feedback & support

The **Help** section of the top-left menu offers three options: star the project on GitHub, send feedback and report an issue. The last two open a prefilled GitHub issue form (labels `feedback` or `bug`, plus `from-app`) that states it comes from the app, with the platform and OS version. Never any song data.

A popup points to these options after 5 to 10 minutes of use, at most once a day. Dismiss it for good with "Don't show again"; the options always stay in the menu.

## Keyboard shortcuts

Use <kbd>Cmd</kbd> on macOS and <kbd>Ctrl</kbd> elsewhere.

| Action | Keys |
|---|---|
| Play or pause | <kbd>Space</kbd> |
| Stop and rewind | <kbd>Shift</kbd> + <kbd>Space</kbd> |
| Play notes with the keyboard | Rows <kbd>Z</kbd>–<kbd>M</kbd> and <kbd>Q</kbd>–<kbd>P</kbd> |
| Undo / redo | <kbd>Cmd</kbd> + <kbd>Z</kbd> / with <kbd>Shift</kbd> |
| Save / save as | <kbd>Cmd</kbd> + <kbd>S</kbd> / with <kbd>Shift</kbd> |
| Open | <kbd>Cmd</kbd> + <kbd>O</kbd> |
| Toggle a step | Click, or <kbd>Enter</kbd> on a focused step; drag to paint |
| Piano roll: add / move / delete a note | Click / drag / right-click or <kbd>Del</kbd> |

## Project layout

| Path | Contents |
|---|---|
| `crates/engine/` | The sound engine: chip channels, mixing and filters, instruments, sequencer. No browser or Tauri dependency. |
| `crates/engine-wasm/` | The engine's WebAssembly exports. |
| `public/chipgrid-worklet.js` | The AudioWorklet that runs the engine in the browser. |
| `src/audio/` | Player, engine loading, loop rendering, WAV, MP3 and OGG encoding, export worker. |
| `src/song/` | Song types, undo store, compilation to the engine, presets, scales, files, autosave and sound packs. |
| `src/platform/` | Files, folders and window close: `web.ts` for the browser, `tauri.ts` for desktop. |
| `src/ui/` | Top bar, sounds, pattern grid, piano roll, save dialog, shortcuts, theme. |
| `src/i18n/` | Every visible string, in English (`en.ts`) and Spanish (`es.ts`). |
| `src-tauri/` | The desktop app. |
| `e2e/` | End-to-end tests and measurements. |
| `examples/` | An example sound pack and "Aventura", an eight-bar example song. |
| `docs/` | The project website and the sound pack format. |

## Contributing

Contributions are welcome: bug reports, sound packs, engine work, translations (the UI strings all live in `src/i18n/`), and testing on Windows and Linux.

1. Open an issue to discuss larger changes first.
2. Fork, create a branch and make your change.
3. Run the checks from [Testing](#testing) that apply to it.
4. Open a pull request against `main`.

## License

ChipGRID is free software under the [GNU Affero General Public License v3.0 or later](LICENSE) (`AGPL-3.0-or-later`). Copyright © 2026 The ChipGRID authors.

Dependencies and the typeface have their own licenses, listed in [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
