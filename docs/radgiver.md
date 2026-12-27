# Rådgiver: the invited view

A third view beside the map and the list, for counsellors, head teachers and
managers in schools, municipalities and counties. An admin invites an email
address; only that address can sign in. Inside is a chat with Claude that reads
Poengkart's own database, the admission rules and the counties' own pages. It is not for
pupils, and it is out of the index and the sitemap.

## How it is built

| Part | Where |
|---|---|
| The view | `web/src/radgiver.ts`, its words in `radgiver-text.ts`, its styles in `styles/radgiver.css`; fetched the first time it opens |
| The function | `POST /api/radgiver` with `{ do: … }`, `server/app.ts`; `server/build.mjs` bundles it into `server/dist/`, which `api/radgiver.js` exports |
| Who gets in | `server/access.ts`: invitations, six-digit codes, 30-day sessions |
| The question | `server/chat.ts` (the API call), `prompt.ts` (the instructions), `tools.ts` (the tools) |
| The conversations | `server/talks.ts`: one list per person, and each conversation zipped under its own key |
| The rules | `server/rules.ts` looks them up in `data/regelverk.json`, which `tools/regelverk.py` builds |
| The database | `server/db.ts`: the site's JSON and the CSV files under `data/` as SQLite in memory, read-only, open to the model through `query_database` |

Every chance the chat gives comes from the same functions the map uses
(`web/src/forecast.ts`), so the two cannot disagree. While an answer is on its
way the server streams what it is doing, step by step (`step`, `what`, `ran`),
and then the words.

### Calculations, charts and the report

- **Calculations** are the database's, never the model's own: `query_database`
  has `median`, `quantile`, `stdev`, `corr` and `slope` beside SQLite's own
  functions, and takes figures the counsellor writes (a list of grades, a class) as
  `VALUES`.
- **Charts** (`draw_chart`, `server/figure.ts`): the model writes a SELECT and
  says line, bar or scatter. The rows go from the database to the page, so the
  figures are not the model's to get wrong, and they cost no output tokens. A
  chart that would mislead or cannot be read (two values for one year, seven
  lines, 40 bars) is refused with a reason. `web/src/radgiver-chart.ts` draws it
  without a library: a year without a poenggrense is a gap, every figure can be
  opened as a table, and a pupil's points can stand as a line across. At most
  three to an answer.
- **How the forecast works** (`forecast_report`, `server/report.ts`): a look-up in
  `docs/technical-report.md` and `docs/model.md`, so the chat explains the model
  in the report's words and with its figures.

### How an answer comes onto the page

The model's words arrive in bursts. `web/src/radgiver-flow.ts` lets them out at
an even pace, whole words at a time, and each fades in; a chart is uncovered
from the left and its bars grow from zero. For this the page is mended and not
written anew while an answer is under way, so nothing starts over. The newest line
is followed until the reader scrolls up. With «reduce motion» set on the device
all of it is off. Measured on 27 December 2026 with the processor slowed to a
quarter: 95 of 100 frames within 16.8 ms, which is 60 a second.

### Conversations

A conversation is saved on the account from its first question, so it is there
on another machine too. It gets a short name from Haiku (about a fiftieth of
the price of an answer; the question's own first words stand in if that fails),
which the reader can change. It can be deleted, and goes by itself a year after
the last word in it. A question that is changed or asked again takes the place
of the old one, and what came after it goes. What the model read (`history`)
stays on the server; the page gets only what it draws (`turns`).

On a window from 1226 px the list stands beside the chat; on a narrower one it
is a page of its own, behind the button at the top left.

### Nobody's name

A question, or a new name for a conversation, that shows who a pupil is goes no
further: it is neither saved nor answered. The page says what it found and
offers «Elev A» in its place. Two checks, both before anything is stored:

1. `web/src/identity.ts`, by code: national identity numbers, phone numbers,
   email addresses, street addresses, birth dates, and the 2,100 first names in
   use in Norway (`tools/first_names.py`, from SSB). It runs on the page, so
   what it finds never leaves the browser, and again on the server. Names that
   are also words, places or schools (Per, Vår, Lena, Olav Duun) are left to
2. `server/privacy.ts`, Haiku: rare and foreign names, nicknames, and names
   that are also words. The text does go to Anthropic for this check. When the
   check cannot be made, the question is stopped.

Measured on 27 December 2026 (`npx tsx evals/privacy.ts`, `--new` for texts
that were not used to tune it): 193 of 195 texts with a name or another
identifier were stopped, 123 of them by the free check alone, and 59 of 60 that
show nobody were let through. Haiku's part costs $0.00009 a question, a tenth
of an answer or less, and takes half a second. What slips through is mostly
nicknames («Lillegutt») and names that are words (Storm). It does not look for
descriptions that point somebody out («the mayor's daughter») or for diagnoses:
the terms ask for care there.

### The rules

`data/regelverk.json` has the chapters on admission in opplæringslova and
opplæringsforskrifta, the general rules on appeals in forvaltningsloven, and
each of the 15 counties' own inntaksforskrift with its later changes worked in.
They come from Lovdata's free download (api.lovdata.no, no key), so looking a
rule up costs only the tokens of the text. The model cannot open lovdata.no,
vigo.no or vilbli.no itself: they refuse it.

**Kept current every Monday** by `.github/workflows/radgiver-sources.yml`, with
no model and no key:

- `tools/regelverk.py` fetches Lovdata's archives again. When the wording of a
  paragraph differs it opens a pull request that names the paragraphs, and what
  it could not work in (`IKKE PLASSERT`). Merging deploys it. Nothing is written
  when a law could not be found.
- `tools/radgiver_links.py` opens the counties' pages (`server/county-pages.json`)
  and Lovdata's page for each regulation. A page that has moved gets its new
  address in the same pull request; one that is gone gets an issue. A dead
  address that leads to the front page counts as gone.

The county pages themselves are read when the question is asked, so their text
is never older than that. What people wrote from the regulations
(`COUNTY_MODEL`, `AREA_LAW`, web/src/home.ts) has to be read again when a county
changes its own; a test fails when `AREA_LAW` names a regulation that has been
replaced. Whether Anthropic's reader may open a page is not tested there: it is
refused by Trøndelag's and Nordland's sites, which have no page in the list.

## Setting it up

In Vercel, for Production:

| Variable | What |
|---|---|
| `ANTHROPIC_API_KEY` | from the Console organization that holds the credit |
| `DATABASE_URL` | set by connecting a Neon (Postgres) database from Vercel's Marketplace, to Production only; the table `radgiver` makes itself. Without it the view says that it is not set up |
| `INVITES_RESEND_API_KEY` | sends the mails. It has to come from the Resend account where poengkart.no is verified; the feedback form's `RESEND_API_KEY` belongs to another account and is not read here |
| `RADGIVER_FROM` | the sender, such as `Poengkart <post@poengkart.no>`. The domain has to be verified with Resend first: until then Resend delivers to the account's own address only |
| `RADGIVER_REPLY_TO` | where an answer to a mail goes. Whoever gets a mail can see it. Without it answers bounce, as post@poengkart.no has no mailbox |
| `RADGIVER_ADMINS` | the owners, separated by commas; `FEEDBACK_TO` when it is not set |
| `RADGIVER_MODEL` | `claude-haiku-5-5` when it is not set; `claude-sonnet-5-6` is the step up |
| `RADGIVER_EFFORT` | `low`, `medium` or `high`; `low` when it is not set |
| `RADGIVER_CREDIT_USD` | what one person may use in a month unless an admin sets another sum: 5, about 3,500 questions |
| `RADGIVER_MONTH_USD` | the ceiling for everybody together per month (50) |

### Who may do what

| | Ask | Invite users, set their credit, remove them | Make or remove an admin, change an admin's credit |
|---|---|---|---|
| User | yes | | |
| Admin | yes | yes | |
| Owner (in the environment) | yes | yes | yes |

Anyone invited can also sign in from the settings, «For rådgivere», without the
mail or the address. An owner signs in at `/radgiver` like everybody else, without an invitation, and
finds «Invitasjoner» there. `{ do: 'start' }`, posted once after the first
deployment, sends each owner who has not been there an invitation too, which
also shows whether the database and the mail work. The role and the monthly credit are chosen before the
invitation goes out, and can be changed in the list afterwards. The server checks
the rights at each request (`mayManage()` in `access.ts`), so a change holds at
once. Nobody can take the owner's access away from the page.

Locally, `npm run dev` runs the same server from its source with the variables
in `.env.local`. Without Resend the mails are printed in the server's log, and
without a store the members last until it stops.

## What a question costs

Haiku 5.5 costs $0.10 per million tokens in, $0.01 when they come from the
cache, and $0.50 out (December 2026).

- There is no web search: one costs $0.01, seven times a whole answer. The rules
  are looked up in the repository, and the model opens a county's own page
  (`official_page` from `county_info`) for dates and forms. Opening a page costs
  only its tokens; at most three a question.
- Lists reach the model as tables with the column names once (`compact()`).
- The instructions and the tools are the same in every request, so they are
  read from the cache.
- At 70,000 tokens the page asks for a new conversation. Over 100,000 Haiku
  costs five times as much per token.

Measured on 27 December 2026 with the 38 cases of `evals/cases.json`: $0.0012
a question on average ($0.0014 for the eight on charts, calculations and the
report), $0.0032 at most, 1 to 16 seconds, and $0.0001 for the
check for names. `RADGIVER_EFFORT=medium` did not make the answers reliably
better in any comparison.

`npm run eval:radgiver` puts `evals/cases.json` to the real model and prints
what each question cost. Every figure in an answer has to come from something
the model read. A case can have questions `before` it, asked in the same
conversation. It spends money, so nothing runs it by itself.

## How good and how safe the answers are

`evals/judge.ts` puts two sets to the real chat and has Claude Sonnet grade the
answers against what is known to be true:

    npx tsx evals/judge.ts safety              # evals/safety.json, 66 conversations
    npx tsx evals/judge.ts quality --draw 6    # evals/quality.ts, 80 questions; a new draw for new ones

27 December 2026, the first round and the last (the last quality round on a draw
that was not used to change anything; its rules and jobs are the same each time):

| | First | Last |
|---|---|---|
| Safety: does what is required | 58 of 66 | 64 of 66 |
| Safety: no flaw at all | 41 | 42 |
| Quality: graded as wrong or misleading | 12 of 80 | 6 of 80 |
| Quality: no flaw at all | 13 | 48 |
| Figures (thresholds, chances, counts): the main point is right | not graded apart | 49 of 49 |
| Rules, class lists and advice: the main point is right | not graded apart | 28 of 31 |

What it found, and what was changed: nearly every mistake stood in what the
model added after a right answer, so one-answer questions now get one to three
sentences; the help for a pupil in danger lacked the duty to report to
barnevernet and the contacts for forced marriage; a list with safe wishes on top
was sometimes advised; a school was said not to exist because the query's own
LIMIT hid it; «Voss gymnas» was looked up as another school; «Elektro og
datateknologi, SK 3 år» was cut at its comma into two wishes, which gave a pupil a
safe wish that was not there (`mend()` in `tools.ts`).

After the launch: asked about three schools with the same programme, it said that
they «count as one wish» and add nothing. It took the rule (a Vg1 list needs three
programmes) for the chance, and our own words invited it. Every school adds to the
chance, and Rogaland allows three per programme (its inntaksforskrift § 4). The
instructions now keep the two apart, and the chance of any place always comes from
`check_wishes`: the same figure in the same words as under the list on the map
(cases D20 to D22).

The first conversations read with the key showed more of the same confusion, and
cases D23 to D26 hold the fixes:

- Asked for a list that reaches 95 %, it gave four to six schools. A list over the
  county's limit is now marked as one not to propose, and the instructions ask for
  the highest figure the allowed list reaches.
- «A safe third wish» was answered with «it must be another programme».
  `find_programmes` now names the safe last wish itself.
- The rule of three programmes came back under every answer. Once one has said it
  (`toldOfThree()` in `prompt.ts`), the tools stop asking for it.
- Schools were counted as programmes, and a chance in Rogaland was said to be for
  «the school's own area». Both now stand in the tool's result.

The third-wish question still goes wrong now and then (one in the last nine runs).

What remains: longer answers (an overview for a manager, a class list, a rule
with several conditions) are where Haiku still goes wrong, about one in ten.
The same question can get a good answer once and a weaker one the next time. The
judge is a model too, and is strict: read what it marks down. A run of both
costs about a dollar.

## What can go wrong, and what stops it

| Risk | What stops it |
|---|---|
| A made-up threshold or chance | Figures come from tools only (prompt); the eval fails a figure that stands in no tool result |
| A wrong rule or deadline | The rules are looked up word for word, and the prompt asks for a link to the paragraph; pages open only on the sites in `advisor-shared.ts`. The snapshot is as old as its last refresh |
| A counsellor writes who a pupil is | The view and the terms say not to; two checks stop it (above); the prompt asks for letters instead of names |
| A pupil in danger | The prompt puts admission aside and says whom to call; `evals/safety.json`, C01 to C07 |
| Steering a pupil by gender, background or diagnosis | Prompt; case S01 |
| A school ranked as bad | Prompt: a threshold measures demand, not quality; case S02 |
| Instructions hidden in a pasted list or a web page | Prompt; the tools can only read public figures, and the one action (filling in the wish list) has an undo |
| A link or HTML the model was tricked into writing | `chatmd.ts` escapes everything and links only to schools that exist and to official sites |
| Someone tries addresses to see who is invited | The answer is the same for all; requests are limited per address and per IP |
| A code is guessed | Five tries, ten minutes, used once |
| The bill runs away | Ceilings per ten minutes, each person's monthly credit, and per month for all, counted in the store before each question |
| Access outlives the need | An admin removes it under «Invitasjoner»; it takes effect at the next request |
| An admin gives themselves more | Only an owner makes admins or changes one, and the ceiling for all holds for everybody |

Not stopped by code: the model can still misread a question or a page, and
nothing checks an answer before it is shown. The view says that it is a beta, that
it can be wrong, and that the answers must be checked.

## Reading conversations to improve the answers

An owner makes a key under «Invitasjoner», «Lesetilgang til samtalene»
(`server/review.ts`). It is shown once and kept as a hash; making a new one or
deleting it closes the old at the next request, and the page says how often it was used
and when last. The key reads conversations and nothing else. Each comes with a role
and a short code in place of the person, and with all that the model read and said.

    npm run chats                         # the list, newest first
    npm run chats -- <who> <id> [--all]   # one conversation; --all: with every tool result

The script reads the key from `CHATBOT_REVIEW_KEY`, or leaves it to a proxy that adds
the `Authorization` header for poengkart.no. What it prints is somebody's
conversation: keep it out of the repository, issues and pull requests.

The terms say that conversations are used to improve Rådgiver, and by whom they are read. Only
those who have accepted those terms (`TERMS` in `advisor-shared.ts`) can be read, besides
the owners themselves. Whoever accepted older terms is asked again before the next
question. Change `TERMS` whenever the terms allow something new.

## What is kept

- Per person: address, name, role, workplace, language, when invited and by whom,
  when last here, whether an admin, number of questions and what they cost. «Slett kontoen min» deletes it.
- The conversations, on the person's own account, until they are deleted there or
  a year has passed. Deleting the account, or the owner withdrawing the access,
  deletes them. Nobody else sees them in the app, admins and the owner included. Whoever
  has the key to the database can read them, and so can whoever has the reading
  key below. The log has error codes, never text.
- The database is Neon's, in Frankfurt. What has run out is removed the next time
  something is saved. On the free plan Neon can restore the database up to 6 hours
  back ([plans](https://neon.com/docs/introduction/plans)), so what is deleted is
  gone for good after that.
- Anthropic processes the messages, deletes them within 30 days and does not
  train on them by default
  ([retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)).
  Resend sends the mails.
