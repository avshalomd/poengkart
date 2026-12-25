# UI rules

What the interface holds itself to. Adapted on 25 December 2026 from
[a list by @gwevans6](https://x.com/gwevans6/status/2135441238375489556) of the
corrections AI-made interfaces need most; the ones that did not fit this app are
at the end. The words themselves come from `CONTEXT.md`.

## Text

- Delete what the reader can act without, and say each fact once per page. The
  level is in the hero's label, so the rows do not repeat «Vg1».
- A field has one label. What the label does not say goes in the placeholder, or
  on the label's tooltip (`.tipped`), never on a line under it.
- Shorter never means less exact. What a figure stands for is never deleted: it
  goes on a tooltip under a dotted line (`.tipped`, a tap opens it on a phone), in
  a fold, or in the help sheet's «Ord du møter». A county's own reservations
  stand in the open, above its figures.
- Plain, literal sentences. No slogans and no «X, ikke Y».
- A button names its action: «Send melding», not «Send».
- No capitals as decoration, and no `·` or `|` between words: write the sentence,
  or let the layout separate them. A test reads every string for this.

## Colour

- Blue is what is chosen, what to press, and the thresholds. Green, amber and
  red are for a chance and nothing else.
- A control lies on the grey `--track` with no border. The average is the one
  field with a border, because it is the one thing the app asks for.

## Surfaces

- Buttons, menus, fields and tags have fully rounded ends, and a button with one
  icon is a circle. Only cards and a box of several lines have a corner. (The
  owner tried 12px corners in December 2026 and did not want them.)
- Cards over the map are solid, not glass. Inside them nothing has a frame: air
  and one hairline separate, and a list or a county page is a flat page.
- A pill is for what sets one thing apart (a private school, figures that
  stopped, a chance) or for a control. What every item has is plain text.
- No coloured left edge, no decorative icons, and nothing pulses.
- A selected state never changes the font weight or moves anything.
- A row that opens something shows a chevron, and all of it can be pressed.

## Order

- The reader's own answer first (the chance), then the threshold, then the
  programmes, then the background.
- A chart opens under the row it is about. There are no tabs over it.
- Background folds behind a native `<details>` at the foot: every year in words,
  the sources. The notes on the figures (another intake, a reprinted table, a
  county held out of the forecast) stay open under the chart, because they
  change how it is read.

## Looked at and left out

- Square marks in the chart: round ones match the map's dots, and a hollow dot
  already means «no threshold».
- `fcNote`, the sentence on what the forecast is, stays on every page (ADR 0001).
