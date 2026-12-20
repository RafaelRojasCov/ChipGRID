---
name: ChipGRID
description: A circuit board you can hear. Midnight-blue solder mask, copper hairlines, gold pads, silkscreen white, NES channel colors as signal LEDs.
colors:
  solder-mask: "#0a1a30"
  mask-well: "#07132a"
  ic-body: "#0f2a4d"
  copper-trace: "#2a5a9c"
  copper-dim: "#1b3d6e"
  silkscreen: "#f2f6fb"
  silkscreen-soft: "#aac0de"
  enig-gold: "#e8b84a"
  enig-gold-dim: "#7d6630"
  action-gold: "#f8b800"
  action-gold-hover: "#ffd35c"
  on-action: "#1a1200"
  app-sunken: "#0a1626"
  app-ground: "#0e1c30"
  app-panel: "#13243b"
  app-raised: "#1e3453"
  app-raised-hover: "#274166"
  app-line: "#22385a"
  app-edge: "#8197b4"
  app-ink: "#eef3fa"
  app-ink-soft: "#a9b9ce"
  pulse-1: "#3cbcfc"
  pulse-2: "#a4e4fc"
  triangle: "#58d854"
  noise: "#c6a8f8"
  dpcm: "#fc7ca4"
typography:
  wordmark:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(3.4rem, 8.4vw, 6rem)"
    fontWeight: 800
    lineHeight: 0.86
    letterSpacing: "0.015em"
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(2.4rem, 5vw, 3.9rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "0.02em"
  title:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "1.55rem"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "0.04em"
  body:
    fontFamily: "Atkinson, system-ui, sans-serif"
    fontSize: "1.1rem"
    fontWeight: 400
    lineHeight: 1.6
  data:
    fontFamily: "Chivo Mono, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "0.8rem"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "0.06em"
  app-body:
    fontFamily: "Atkinson Hyperlegible Next Variable, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
rounded:
  none: "0px"
  control: "6px"
  well: "10px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "22px"
  lg: "40px"
  region: "112px"
components:
  pad-primary:
    backgroundColor: "{colors.action-gold}"
    textColor: "{colors.on-action}"
    typography: "{typography.title}"
    rounded: "{rounded.none}"
    padding: "8px 22px"
    height: "44px"
  pad-primary-hover:
    backgroundColor: "{colors.action-gold-hover}"
  pad-outline:
    backgroundColor: "{colors.mask-well}"
    textColor: "{colors.enig-gold}"
    rounded: "{rounded.none}"
    padding: "8px 22px"
    height: "44px"
  pad-outline-hover:
    backgroundColor: "{colors.enig-gold}"
    textColor: "{colors.on-action}"
  chip-package:
    backgroundColor: "{colors.ic-body}"
    textColor: "{colors.silkscreen}"
    rounded: "{rounded.none}"
    padding: "30px 16px 26px 22px"
  mixer-well:
    backgroundColor: "{colors.mask-well}"
    textColor: "{colors.silkscreen}"
    rounded: "{rounded.none}"
    padding: "18px"
  app-control:
    backgroundColor: "{colors.app-raised}"
    textColor: "{colors.app-ink}"
    rounded: "{rounded.control}"
  app-well:
    backgroundColor: "{colors.app-sunken}"
    textColor: "{colors.app-ink}"
    rounded: "{rounded.well}"
---

# Design System: ChipGRID

## Overview

**Creative North Star: "The Populated Board"**

ChipGRID looks like a circuit board you can hear. The landing is one PCB: the five NES channels are IC packages on a bus, the step grid is the routing grid, and live signal pulses travel the traces in time with the real audio. The app wears the same material in a quieter register: a matte midnight-blue mask, gold only for the primary action, silkscreen white for text.

Density is engineered, not ornamental. Everything has a reference designator, a value or a label; nothing is decorative glass or gradient. Square corners and board-edge details (corner mounting holes, pin-1 dimples, gold pin rows) carry the world on the landing. The app softens corners slightly (6px/10px) for long sessions but keeps the same palette and the single gold accent.

**Key Characteristics:**
- Solder-mask blue ground with a 0.1-inch dot/via grid on the landing only.
- Copper traces are lighter-blue hairlines (2px bus and traces, 1px outlines).
- Gold is the only accent and means the primary action or a pin.
- Channel colors are signal LEDs and stay identical in every view.
- Atkinson Hyperlegible carries all reading text; Barlow Condensed and Chivo Mono are silkscreen.

## Colors

A dark, cool, near-monochrome blue field with one gold voice and five fixed signal colors.

### Primary
- **Action Gold** (#f8b800): primary pad fill, focus ring on the landing, app accent (play, export, caret, slider thumb, selection). NES gold.
- **ENIG Gold** (#e8b84a): pins, pad outlines, via rings, feature terms, the GRID half of the wordmark. Dim gold (#7d6630) marks every fourth step pad and the mounting holes.

### Neutral
- **Solder Mask** (#0a1a30): landing page ground. **Mask Well** (#07132a): recessed areas, code, mixer, outline pad fill. **IC Body** (#0f2a4d): chip packages, mixer rows, the floating volume bar.
- **Copper Trace** (#2a5a9c) and **Copper Dim** (#1b3d6e): bus, traces, borders, table rules, scrollbar.
- **Silkscreen** (#f2f6fb) primary text; **Silkscreen Soft** (#aac0de) secondary text and labels.
- App surfaces from deepest to nearest: sunken (#0a1626), ground (#0e1c30), panel (#13243b), raised (#1e3453, hover #274166); line (#22385a, decorative), edge (#8197b4, the 3:1 control border), ink (#eef3fa), ink-soft (#a9b9ce). The app palette is its own set, deliberately a step apart from the landing mask.

### Signal (channel colors)
- **Pulse 1** (#3cbcfc), **Pulse 2** (#a4e4fc), **Triangle** (#58d854), **Noise** (#c6a8f8), **DPCM** (#fc7ca4). Used only on chips, step pads, mixer names, trace pulses and status ticks. Never as button or surface fills outside the mixer mute state (DPCM pink, mute only).

### Named Rules
**The One Gold Rule.** Gold marks the primary action, pins and pad outlines. It never fills a surface and never tints body text.
**The Signal Color Rule.** The five channel colors are functional LEDs with the same meaning on the landing and in the app. They are not available as decorative accents.

## Typography

**Display Font:** Barlow Condensed (800 display, 600/700 labels) with Arial Narrow fallback
**Body Font:** Atkinson (landing) / Atkinson Hyperlegible Next Variable (app), system-ui fallback
**Label/Mono Font:** Chivo Mono, tabular figures

**Character:** Condensed uppercase silkscreen for what a board would print, a hyper-legible humanist for everything read, monospaced for designators and values.

### Hierarchy
- **Wordmark** (800, clamp(3.4rem, 8.4vw, 6rem), 0.86): CHIP in silkscreen white, GRID in ENIG gold, beside the mark. In the app, 18px/800 uppercase, tracking .04em.
- **Headline** (800, clamp(2.4rem, 5vw, 3.9rem), 0.98, uppercase, max 20ch): region titles.
- **Title** (800, 1.5-1.55rem, uppercase, .04-.06em): channel names, feature terms (gold), mixer title, pad labels (700, 1.15rem).
- **Body** (400, 1.1rem, 1.6): landing prose, max 56-66ch. App body is 14px/20px, label 12px, title 15px.
- **Data** (Chivo Mono 400-500, .78-.95rem, .04-.08em, uppercase for headers): reference designators, channel type, bus label, table heads, code.

### Named Rules
**The Silkscreen Rule.** Barlow Condensed and Chivo Mono print labels, names and designators. Paragraphs are always Atkinson.

## Layout

Landing: a 1360px max container with 64px side margin (40px under 640px). The first viewport is the full-height board: wordmark and actions on top, a five-column bank of chips (gap 22px) over a shared bus, collapsing under 900px to a single column on a vertical bus rail. Regions below separate by 112px (80px mobile) and are built from ruled tables and two-column definition lists, not cards. Hit targets are 44px minimum.

App: fixed regions (topbar 64px, sidebar 240px, bars 48px) with 12-16px internal rhythm; layout minimums are protected by e2e tests.

## Elevation & Depth

Flat and tonal. Depth is conveyed by well vs body vs mask value steps and by 1-2px copper borders, never by blur. The single exception is the floating volume bar on the landing, which carries a soft ambient shadow (`0 10px 24px -6px rgba(0,0,0,.65)`) because it floats over scrolling content.

### Named Rules
**The Flat Board Rule.** Surfaces are flat. Separation is a border or a tonal step; a shadow appears only on elements that float above scrolling content.

## Shapes

Landing: strictly square corners, with circles only for vias, mounting holes and dimples; 1-2px copper borders; gold pin rows (repeating 5px/11px) on chip long edges; a pin-1 dimple per chip. App: 6px controls and steps, 10px wells and notices. The mark is a 3x3 IC package with sixteen gold pads and one channel-colored cell on the diagonal.

## Components

### Pads (buttons)
- **Shape:** square, 44px high, 2px gold border, uppercase Barlow 700 1.15rem, tracking .06em.
- **Primary:** Action Gold fill, near-black text (#1a1200). Hover to #ffd35c.
- **Outline:** mask-well fill, ENIG gold text and border; hover fills gold with dark text.
- **Focus:** 3px Action Gold outline, 3px offset (landing); 2px white outline (app).

### Chips (channel packages)
IC Body fill, 1px copper border, gold pin rows left and right, pin-1 dimple, LED square top-right that flashes the channel color on a hit, reference designator (U1..U5), channel name in its signal color, type line in data font. Under it, a 16-column row of step pads: well fill, copper-dim border, channel color when on, white outline for the playing step.

### Traces and bus
2px copper trace from each chip to a gold-ringed via on a 3px bus line; a 6x16 pulse in the channel color travels the trace on each note.

### Mixer
Mask-well panel; rows on IC Body with channel-named labels and a 8px color square, 44px icon buttons (solo gold, mute pink), square-thumb sliders on a 4px copper track.

### Inputs / Range
Square 14x22 thumb in the channel or gold color with a mask-colored border on a 4px copper track. App inputs use the 1px edge border (#8197b4) and an inset white focus ring.

### Tables and lists
Ruled, not boxed: 2px copper top rule, 1px copper-dim row rules, no fills. Status ticks are 10px squares (green filled for done, gold outline for todo).

## Do's and Don'ts

### Do:
- **Do** keep gold to the primary action, pins and pad outlines.
- **Do** keep the five channel colors tied to their channels in every view.
- **Do** print labels in Barlow Condensed or Chivo Mono and read text in Atkinson.
- **Do** separate surfaces with copper hairlines and tonal steps.
- **Do** keep landing corners square; use the 6px/10px app radii only in the app.

### Don't:
- **Don't** use glass, gradient fills or blur as decoration; the only gradients are the dot grid and pin rows.
- **Don't** use channel colors as decorative accents or button fills.
- **Don't** set paragraphs in the condensed or mono faces.
- **Don't** reintroduce the old neutral-gray Pulso8 look or its name.
- **Don't** invent proof (counts, testimonials, benchmarks); none exist.
