# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Indie game developers who need retro music and sound effects for their games and export loop-ready audio, plus chiptune hobbyists who compose for the sound itself. (Inferred from the product and the name's "Game-audio" acronym; not yet confirmed by the owner.)

## Product Purpose
ChipGRID (Game-audio Retro Instrument Designer; formerly Pulso8) is a free, open source (AGPL-3.0-or-later) music studio with a real NES-style sound engine written in Rust and compiled to WASM. It runs in the browser and as a Tauri desktop app for macOS. Users build patterns on a step grid and a piano roll, design instruments, arrange full songs on a timeline, mix tracks, generate ideas with a rule-based generator, and export WAV, MP3 and OGG.

## Positioning
A real 2A03-style engine (two pulse channels, triangle, noise, DPCM samples) with a modern editor, free and open source, no account. A tracker-era tool without the tracker learning curve.

## Operating Context
Used at a desk, usually in a dim room, for long sessions with headphones. Bilingual UI (English and Spanish). Landing page at chipgrid.app (GitHub Pages) plays a live five-stem demo of the engine.

## Capabilities and Constraints
- Channels keep fixed NES colors (pulse 1, pulse 2, triangle, noise, DPCM); they are functional, not decorative.
- App contrast is verified by `src/ui/theme.test.ts`; Atkinson Hyperlegible is used for accessibility.
- Existing `.pulso8` files must keep opening.
- Layout minimum widths are enforced by e2e tests (song title field at 1280x720).
- Domain: chipgrid.app. Repository to be recreated under the new name.

## Brand Commitments
- Name: ChipGRID, written with GRID in capitals. GRID = Game-audio Retro Instrument Designer.
- Domain chipgrid.app.

## Evidence on Hand
Real demo stems and pattern data in `docs/assets/stems/`, an example render `examples/Aventura.wav`, a screenshot of the app. No testimonials, user counts or benchmarks exist; do not invent any.

## Product Principles
1. The grid is the product: the step grid and piano roll are the identity, not decoration.
2. Sound first: the landing page plays the real engine, it does not describe it.
3. Open and honest: no fake proof, no accounts, no upsell.
4. Legible for long sessions: accessibility beats ornament in the app.

## Accessibility & Inclusion
WCAG AA contrast minimum, keyboard operable, visible focus, reduced motion respected, English and Spanish.
