/* One question to Claude: the conversation so far, the tools, and the answer
   streamed to the page as lines of JSON.

   The server keeps no conversation. The page holds it, exactly as the API
   returned it, and sends it back with the next question; when an answer is
   complete it is told what to add. The API checks that nothing earlier has
   been changed. After a deployment the instructions may differ from the ones
   an open conversation began with; `drop_block` then costs the model its
   earlier thinking instead of costing the reader the conversation. */
import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessage, BetaMessageParam, BetaToolUnion } from '@anthropic-ai/sdk/resources/beta';
import { isOfficial } from '../web/src/advisor-shared.ts';
import { Context, contextOf, DOMAINS, screenOf, SYSTEM } from './prompt.ts';
import { type Action, makeTools } from './tools.ts';

/* Haiku, on the owner's credits (27 Dec 2026). RADGIVER_MODEL moves it up, to
   claude-sonnet-5-6 say, without a change here. */
export const MODEL = () => process.env.RADGIVER_MODEL || 'claude-haiku-5-5';
const EFFORTS = ['low', 'medium', 'high'] as const;
const EFFORT = () => EFFORTS.find(e => e === process.env.RADGIVER_EFFORT) || 'low';
const MAX_STEPS = 10, MAX_TOKENS = 12_000;
/* Past this many tokens the page asks for a new conversation: every question
   pays for all that came before it, and over 100,000 Haiku costs five times
   as much per token. */
const FULL = 70_000;

export type Out =
  | { t: 'text'; d: string }
  | { t: 'step'; name: string }
  | { t: 'cite'; url: string; title: string }
  | { t: 'action'; action: Action }
  | { t: 'done'; append: BetaMessageParam[]; full: boolean }
  | { t: 'error'; code: 'busy' | 'refused' | 'long' | 'setup' | 'error' };

/* Dollars per million tokens: input, cache read, output. A cache write is
   1.25 × input. A model missing here is priced as the dearest, so that the
   ceilings hold. Prices of 10 Dec 2026. */
const PRICES: [string, number, number, number][] = [
  ['claude-haiku-5-5', 0.1, 0.01, 0.5], ['claude-opus-5-6', 4, 0.2, 20], ['claude-opus-5-5', 4, 0.2, 20], ['claude-opus', 5, 0.5, 25],
  ['claude-sonnet-5', 2, 0.2, 10], ['claude-sonnet', 3, 0.3, 15],
];
const promptOf = (u: BetaMessage['usage']) => (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
const SEARCH_USD = 0.01;
export function costOf(m: Pick<BetaMessage, 'model' | 'usage'>): number {
  const [name, i, r, o] = PRICES.find(([k]) => m.model.startsWith(k)) || ['', 10, 1, 50], u = m.usage;
  const dear = name.startsWith('claude-haiku') && promptOf(u) > 100_000 ? 5 : 1;
  return dear * ((u.input_tokens || 0) * i + (u.cache_creation_input_tokens || 0) * i * 1.25 + (u.cache_read_input_tokens || 0) * r + (u.output_tokens || 0) * o) / 1e6
    + (u.server_tool_use?.web_search_requests || 0) * SEARCH_USD;
}

const ROLES = new Set(['user', 'assistant']);
/** The page's copy of the conversation, if it has the shape of one. What the
    blocks hold is the API's to judge: it signs what it must recognise. */
export function readHistory(raw: unknown): BetaMessageParam[] | null {
  if (!Array.isArray(raw) || raw.length > 400) return null;
  for (const m of raw) if (!m || !ROLES.has(m.role) || !Array.isArray(m.content) || !m.content.length) return null;
  if (raw.length && (raw[0].role !== 'user' || raw[raw.length - 1].role !== 'assistant')) return null;
  return raw.map(m => ({ role: m.role, content: m.content }));
}

export const newClient = () => new Anthropic({ maxRetries: 2, timeout: 240_000 });

export interface Ask { history: BetaMessageParam[]; text: string; context: Context; signal?: AbortSignal; client?: Anthropic;
  /** told the price of every reply, also one that was cut off */
  spent?: (usd: number) => void }
/** Put the question and yield what the page shows. */
export async function* ask({ history, text, context, signal, client = newClient(), spent = () => {} }: Ask): AsyncGenerator<Out, void> {
  let last: BetaMessage | null = null, seen = 0;
  const actions: Action[] = [];
  const model = MODEL(), haiku = model.startsWith('claude-haiku');
  const web = { allowed_callers: ['direct' as const], allowed_domains: DOMAINS };
  const question: BetaMessageParam = { role: 'user', content: [{ type: 'text', text: contextOf(context, text) }, { type: 'text', text }] };
  const runner = client.beta.messages.toolRunner({
    model, max_tokens: MAX_TOKENS, max_iterations: MAX_STEPS, stream: true,
    // the whole conversation goes with each request: a message thread would
    // have Anthropic keep it for us
    thread: false,
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    cache_control: { type: 'ephemeral' },
    thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
    output_config: { effort: EFFORT() },
    // a declined question goes to another model where there is one to go to; Haiku has none
    betas: ['thinking-binding-controls-2026-08-01', ...(haiku ? [] : ['server-side-fallback-2026-07-01' as const])],
    ...(haiku ? {} : { fallbacks: 'default' as const }),
    tools: [
      ...makeTools(a => actions.push(a), () => screenOf(context)),
      { type: 'web_search_20260318', name: 'web_search', max_uses: 1, user_location: { type: 'approximate', country: 'NO', timezone: 'Europe/Oslo' }, ...web } satisfies BetaToolUnion,
      { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 3, max_content_tokens: 8_000, ...web } satisfies BetaToolUnion,
    ],
    messages: [...history, question],
  }, { signal });

  try {
    for await (const stream of runner) {
      let paid = false;
      const cites: Out[] = [];
      try {
        for await (const e of stream) {
          if (e.type === 'content_block_start') {
            const b = e.content_block;
            if (b.type === 'tool_use' || b.type === 'server_tool_use') yield { t: 'step', name: b.name };
            // text that resumes after a tool begins a paragraph of its own
            else if (b.type === 'text' && seen && e.index === 0) yield { t: 'text', d: '\n\n' };
          } else if (e.type === 'content_block_delta') {
            if (e.delta.type === 'text_delta') { seen += e.delta.text.length; yield { t: 'text', d: e.delta.text }; }
            else if (e.delta.type === 'citations_delta' && e.delta.citation.type === 'web_search_result_location') {
              const c = e.delta.citation;
              if (isOfficial(new URL(c.url).hostname)) cites.push({ t: 'cite', url: c.url, title: c.title || new URL(c.url).hostname });
            }
          } else if (e.type === 'content_block_stop') yield* cites.splice(0);     // a source stands behind what it supports
          // a tool may have asked for something while the last reply was read
          while (actions.length) yield { t: 'action', action: actions.shift()! };
        }
        last = await stream.finalMessage();
        spent(costOf(last));
        paid = true;
      } finally {
        if (!paid && stream.currentMessage) spent(costOf(stream.currentMessage));
      }
    }
    while (actions.length) yield { t: 'action', action: actions.shift()! };
    if (last?.stop_reason === 'refusal') { yield { t: 'error', code: 'refused' }; return; }
    if (last?.stop_reason !== 'end_turn') { yield { t: 'error', code: 'long' }; return; }
    yield { t: 'done', append: runner.params.messages.slice(history.length), full: promptOf(last.usage) + (last.usage.output_tokens || 0) > FULL };
  } catch (e) {
    if (signal?.aborted || e instanceof Anthropic.APIUserAbortError) return;
    const busy = e instanceof Anthropic.RateLimitError || (e instanceof Anthropic.APIError && e.status === 529);
    const setup = e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError;
    // the kind of failure, never the conversation: only a malformed request (400) is worth its message
    console.error('[radgiver]', (e as Error).name, e instanceof Anthropic.APIError ? `${e.status} ${e.requestID || ''} ${e.status === 400 ? e.message.slice(0, 300) : ''}` : (e as Error).message);
    yield { t: 'error', code: busy ? 'busy' : setup ? 'setup' : 'error' };
  }
}
