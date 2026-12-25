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
- Plain, literal sentences. No slogans and no «X, ikke Y».
- A button names its action: «Send melding», not «Send».
- No capitals as decoration, and no `·` or `|` between words: write the sentence,
  or let the layout separate them. A test reads every string for this.

## Surfaces

- A pill is for what sets one thing apart (a private school, figures that
  stopped, a chance) or for a control. What every item has is plain text.
- As few borders as possible and never one inside another. No coloured left edge.
- No decorative icons, and nothing pulses.
- A selected state never changes the font weight or moves anything.
- A row that opens something shows a chevron, and all of it can be pressed.
- Long notes fold behind a native `<details>`.

## Looked at and left out

- Square marks in the chart: round ones match the map's dots, and a hollow dot
  already means «no threshold».
- No gradients: the glass over the map and the fade behind the school's name
  carry contrast.
- The county's notes on a school's figures stay in the open. They change how the
  chart above them is read.
- `fcNote`, the sentence on what the forecast is, stays on every page (ADR 0001).
