# UI rules

What the interface holds itself to. Adapted on 25 December 2026 from
[a list by @gwevans6](https://x.com/gwevans6/status/2135441238375489556) of the
corrections AI-made interfaces need most; the ones that did not fit this app are
at the end. Parts [2](https://x.com/gkurttech/status/2136422260567314558) and
[3](https://x.com/gkurttech/status/2137095387035128179) of @gkurttech's videos were
added on 27 December, and [4](https://x.com/gkurttech/status/2137453999968153607) and
[5](https://x.com/gkurttech/status/2137800281685471526) on the 29th. The words themselves come from `CONTEXT.md`.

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
- An error says what failed and what to do about it, never «Noe gikk galt». An empty
  search names what was searched for.
- What the reader can see happen gets no notice in the corner: a copied list says
  «Kopiert» on its own button. Notices are for what cannot be seen.
- No greeting. The first line of a page says what it is for.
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

## Size and edges

- Seven text sizes: 12, 13, 14, 16, 19, 24 and 32px. A test reads the style
  sheets for any other. Weight and colour tell two things of one size apart.
- One column of 860px for the list and the county pages, and 480px for every
  dialog, the search and the school's sheet.
- What stands under a heading starts at its left edge, to the pixel. A row's
  highlight may reach further out; its text and its hairline may not.
- Scrollbars are thin and grey. A headless browser hides them: look at a new
  scrolling box with `ignoreDefaultArgs: ['--hide-scrollbars']`.

- Figures in a column end under one another, percentages too, and a percentage's tag
  has one width.
- The corner of something inside a box is the box's own less the padding between them.

- The search is a round button at every size. Pressed, it stretches over the whole
  row and hides the views beside it, and the hits hang below. Nothing opens in the
  middle of the window while that row is in sight.
- Look at a change on a 320px phone, on a phone held sideways (667x331) and at
  Ekstra stor, in both languages. The control card, an opened legend and the
  figure just typed have to be whole there, and no label breaks inside a word.
- Most readers hold an iPhone. What Safari leaves the page there, its toolbar shown:
  375x549 (SE), 390x699 (16e), 393x695 (16), 402x714 (17, 17 Pro), 420x746 (Air),
  430x775 (Plus), 440x796 (Pro Max), and about 750x340 sideways. Look at 402 and 390
  first, dark, in both languages; `web/e2e/mobile-iphone.spec.ts` holds what was found.
- On a phone the map is framed again whenever the cards over it change (`reframe`), but
  never after the reader has moved it.
- The script never focuses a menu after a tap: an iPhone opens it. No ring after a tap.
- The build wraps a selector list that holds `:has()` in `:is()`, and all of it takes the
  strongest part's specificity: write such rules one selector at a time.
- A dialog's title and ✕ stay in sight while it scrolls.

## Pages

- A page opens on one thing to look at. A county's page and a programme's open on the
  county's map (`countymap.ts`): from edge to edge on a phone, beside the words where
  there is room. It is drawn by the build and has no script.
- Those pages have the app's own header, with the mark in the same place to the pixel.
- The address holds what a sent link has to show: the filters, and in the list its rows,
  its order and its place (`router.ts`). It never holds the average, the home or the
  reader's position.
- A control stands by what it changes: the Vg1 in the count over the list is the switch,
  as in the map's legend. The settings are in groups, with air inside a group and a line
  between two.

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
- Logos in place of names: a school's name is what the reader looks for, and the
  counties' arms are not ours to use.
- A colour of its own for the pages, away from beige: the only beige is the land on the
  map, which is Voyager's.
- Arrows on buttons: there are none. ↗ marks a link that leaves the site.
- `fcNote`, the sentence on what the forecast is, stays on every page (ADR 0001).
