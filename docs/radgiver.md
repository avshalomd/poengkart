# Rådgiver: the invited view

A third view beside the map and the list, for counsellors, head teachers and
managers in schools, municipalities and counties. The owner invites an email
address; only that address can sign in. Inside is a chat with Claude that reads
Poengkart's own database and the official admission pages. It is not for
pupils, and it is out of the index and the sitemap.

## How it is built

| Part | Where |
|---|---|
| The view | `web/src/radgiver.ts`, its words in `radgiver-text.ts`, its styles in `styles/radgiver.css`; fetched the first time it opens |
| The function | `POST /api/radgiver` with `{ do: … }`, `server/app.ts`; `server/build.mjs` bundles it into `server/dist/`, which `api/radgiver.js` exports |
| Who gets in | `server/access.ts`: invitations, six-digit codes, 30-day sessions |
| The question | `server/chat.ts` (the API call), `prompt.ts` (the instructions), `tools.ts` (the tools) |
| The database | `server/db.ts`: the site's JSON and the CSV files under `data/` as SQLite in memory, read-only, open to the model through `query_database` |

Every chance the chat gives comes from the same functions the map uses
(`web/src/forecast.ts`), so the two cannot disagree. The server keeps no
conversation: the browser tab holds it and sends it back with each question.

## Setting it up

In Vercel, for Production:

| Variable | What |
|---|---|
| `ANTHROPIC_API_KEY` | from the Console organization that holds the credit |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | set by connecting an Upstash Redis database from Vercel's Marketplace; without them the view says that it is not set up |
| `RESEND_API_KEY` | sends the mails; there already, for the feedback form |
| `RADGIVER_FROM` | the sender, such as `Poengkart <post@poengkart.no>`. The domain has to be verified with Resend first: until then Resend delivers to the account's own address only |
| `RADGIVER_ADMINS` | who may invite; `FEEDBACK_TO` when it is not set |
| `RADGIVER_MODEL` | `claude-haiku-5-5` when it is not set; `claude-sonnet-5-6` is the step up |
| `RADGIVER_EFFORT` | `low`, `medium` or `high`; `low` when it is not set |
| `RADGIVER_MONTH_USD`, `RADGIVER_DAY_USD` | ceilings for everybody per month (50) and for one person per day (1) |

The admin signs in at `/radgiver` like everybody else and finds «Invitasjoner» there.

Locally, `npm run dev` runs the same server from its source with the variables
in `.env.local`. Without Resend the mails are printed in the server's log, and
without a store the members last until it stops.

## What a question costs

Haiku 5.5 costs $0.10 per million tokens in, $0.01 when they come from the
cache, and $0.50 out (December 2026). One web search costs $0.01, as much as
100,000 tokens in, so it is the search that counts:

- The model opens the county's own page (`official_page` from `county_info`)
  before it searches. Opening a page costs only its tokens. At most one search
  and three pages a question. The intake areas of Akershus, Trøndelag and
  Vestland come from `web/src/home.ts`, with the regulation, and need neither.
- Lists reach the model as tables with the column names once (`compact()`).
- The instructions and the tools are the same in every request, so they are
  read from the cache.
- At 70,000 tokens the page asks for a new conversation. Over 100,000 Haiku
  costs five times as much per token.

Measured on 27 December 2026 with 16 to 18 cases, four times: $0.0014 a
question on average, $0.0044 at most, 1 to 23 seconds. A question that needs a
search costs about a cent more. `RADGIVER_EFFORT=medium` doubled the cost
($0.0035) and did not make the answers reliably better. The figures in the
tables were right in every answer read; the slips were in the words around them
(a wrong superlative, a rounded share), which is why the prompt asks for few.

`npm run eval:radgiver` puts `evals/cases.json` to the real model and prints
what each question cost. Every figure in an answer has to come from something
the model read. It spends money, so nothing runs it by itself.

## What can go wrong, and what stops it

| Risk | What stops it |
|---|---|
| A made-up threshold or chance | Figures come from tools only (prompt); the eval fails a figure that stands in no tool result |
| A wrong rule or deadline | The prompt asks for an official page and a link to it; search and fetch reach only the sites in `advisor-shared.ts` |
| A counsellor pastes names or a national identity number | The view says not to; eleven digits that form such a number are stopped on the page and again on the server; the prompt asks for letters instead of names. A name is not detected by code |
| Steering a pupil by gender, background or diagnosis | Prompt; case S01 |
| A school ranked as bad | Prompt: a threshold measures demand, not quality; case S02 |
| Instructions hidden in a pasted list or a web page | Prompt; the tools can only read public figures, and the one action (filling in the wish list) has an undo |
| A link or HTML the model was tricked into writing | `chatmd.ts` escapes everything and links only to schools that exist and to official sites |
| Someone tries addresses to see who is invited | The answer is the same for all; requests are limited per address and per IP |
| A code is guessed | Five tries, ten minutes, used once |
| The bill runs away | Ceilings per ten minutes, per person and day, and per month, counted in the store before each question |
| Access outlives the need | The owner removes it under «Invitasjoner»; it takes effect at the next request |

Not stopped by code: the model can still misread a question or a page, and
nothing checks an answer before it is shown. The view says that KI can be wrong.

## What is kept

- Per person: address, name, role, workplace, language, when invited and last
  here, number of questions and what they cost. «Slett kontoen min» deletes it.
- Conversations: not on the server. The log has error codes, never text.
- Anthropic processes the messages, deletes them within 30 days and does not
  train on them by default
  ([retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)).
  Resend sends the mails.
