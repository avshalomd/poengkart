# Checks that stop old mistakes

Made on 1 January 2027 by reading what had already gone wrong here, and asking
of each bug which simple, general check would have stopped it. CI runs them all
on every pull request.

| Check | Where | What it stops |
|---|---|---|
| Strict types | `npm run typecheck` | a model or school field the small start file leaves out (`META_KEYS`, `SCHOOL_KEYS`), a text key that does not exist, a text that misses an argument, code nothing reaches |
| Lint | `npm run lint` (`.oxlintrc.json`) | `[object Object]` in a sentence, a promise nobody waits for, a comparison that is always true |
| Python lint | `ruff check` (`pyproject.toml`) | a name that does not exist, a dict key written twice, an argument in the wrong place |
| Workflows | `actionlint` | a step or an output that does not exist, a broken shell script |
| Files that must agree | `tools/tests/test_guards.py` | a pipe that hides a failure, a schedule GitHub will switch off, a package missing from the requirements, a map host the content policy blocks, the report form refusing the site's own address, two schools on one point |
| Stylesheets | `web/test/node/css.test.ts` | a hover state that sticks on a phone, a style only a mouse gets |
| Built pages | `web/screens/pages.spec.ts` | a dead link, two titles, `undefined` in the text, a picture host Vercel refuses |
| Every screen | `npm run e2e:screens` (`web/screens/`) | 35 screens at ten sizes: cut or covered text, a page or box that scrolls sideways, small tap targets, faint text, controls without a name, the other language's words, lost keyboard focus |

## How much they catch

259 past commits were read to write the checks, and 112, picked by a hash, were
left unread until the checks were done. Those 112 describe about 181 separate
bugs.

- **About 12 of the 181 (7 %)** would have been caught by the checks as first
  written. Six of them were shown by running the sweep on the site as it was
  before the fix; the other six are a judgement from reading the fix.
- **About 26 (14 %)** with the rules added after reading what was missed: a box
  that scrolls sideways, a field that cuts its value, faint text, the other
  language's words, relative links, commands that do not exist. This figure is
  no longer blind, so expect new bugs to be caught at the lower rate.

The counts are one reader's, and a bug could be split or joined differently.
Most bugs fixed here also have a test of their own, which stops that bug coming
back; those tests are not counted.

Layout is where the checks help most. What they cannot see: a table from a
county read wrongly, two figures that are each plausible and disagree, a wrong
word, and Back, focus and redraw going wrong in a sequence nobody walked. Those
need a second reading of the source, the figure invariants and random clicking.

## Adding to them

- A new screen is one line in `web/screens/states.ts`.
- A new fault is one rule in `web/screens/faults.ts`. It must hold on every
  screen and name no part of this site.
- An exception needs a reason beside it. There is no file of old errors to
  ignore, on purpose: such lists hide new bugs.
- A rule that needs many exceptions is dropped. Two were: «1 schools» in the
  texts, and the year digit of a programme's Grep code against its level.
