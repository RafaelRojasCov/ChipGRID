---
version: 1
slug: "docs-index-html"
primary_target: "docs/index.html"
related_targets: ["src/ui/App.tsx"]
---

# Surface brief: ChipGRID landing (docs/index.html) and app shell

Mode: Persuade (landing), Operate (app: brand in details only).
Audience: indie game developers and chiptune makers. Action: open/download the app; hear the engine first.
Assumptions (owner did not answer the init round): users = indie gamedevs; channel colors, Atkinson in the app, layout and contrast tests stay untouched.

## Direction contract

THESIS: ChipGRID is a circuit board you can hear. The page is one populated PCB, not a product page: the five NES channels are chips on a bus, the step grid is the routing grid. Refuses the split hero plus feature-card row.
OWN-WORLD: Matte midnight-blue solder mask ground (#0a1a30 family, deeper wells), copper traces as lighter blue hairlines on a 0.1-inch pitch dot/via grid, ENIG gold pads and accent (#e8b84a / NES gold #f8b800), white silkscreen labels with reference designators (U1..U5, C, TP). Channel colors stay NES (pulse blue/light blue, triangle green, noise lilac, DPCM pink) as LED-like signal colors on traces and pads only. Square corners, board-edge notches, pin-1 dimples; no glass, no gradients as decoration.
STORY: Visitor hears real music immediately, sees which chip plays which track, understands "real NES-style engine, free, open source", and downloads or opens the app. No invented proof.
FIRST VIEWPORT: Board fills the viewport. Top-left: large ChipGRID wordmark in silkscreen (Barlow Condensed 800; CHIP in white, GRID in gold) with the line "Game-audio Retro Instrument Designer" beneath it; top-right the two actions (Open in browser / Download) as gold pads. Center and right: five IC packages U1-U5 (one per channel) wired to a bus by traces; the existing live step tiles run as pad rows under each chip, signal pulses travel the traces in time with the real audio. Floating volume control stays. Primary action is the gold pad top-right and repeated at the end.
FORM: canon-adjacent electronics world, direction 4 of my grounded list (PCB silkscreen on solder mask), seed:0715bbc7e5c33867.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Type
Display and labels: Barlow Condensed (700/800), uppercase tracking .04em. Designators, values, data: Chivo Mono (tabular). Body on landing and everything in the app: Atkinson Hyperlegible (unchanged).

## Logo
docs/assets/mark.svg (IC package, 3x3 grid, diagonal of channel colors) and docs/assets/logo.svg (app icon). Final; do not redraw.

## Unresolved
Social image (og) and README screenshot need a recapture after the app reskin.
