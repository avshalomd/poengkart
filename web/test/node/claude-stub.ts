/* A stand-in for the Messages API: replies written by the test, sent as the
   event stream the SDK reads. It checks the plumbing around the model, never
   what the model would say. */
import Anthropic from '@anthropic-ai/sdk';

type Block = { type: string; [k: string]: any };
export type Reply = { content: Block[]; stop_reason: string; usage?: Record<string, any> } | { status: number };

function sse(r: Exclude<Reply, { status: number }>, n: number): string {
  const ev: any[] = [{ type: 'message_start', message: { id: `msg_${n}`, type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1, ...r.usage } } }];
  r.content.forEach((b, index) => {
    if (b.type === 'text') {
      ev.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '', citations: null } });
      for (const c of b.citations || []) ev.push({ type: 'content_block_delta', index, delta: { type: 'citations_delta', citation: c } });
      ev.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text } });
    } else if (b.type === 'tool_use') {
      ev.push({ type: 'content_block_start', index, content_block: { ...b, input: {} } },
        { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
    } else if (b.type === 'thinking') {
      ev.push({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } },
        { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: b.signature } });
    }
    ev.push({ type: 'content_block_stop', index });
  });
  ev.push({ type: 'message_delta', delta: { stop_reason: r.stop_reason, stop_sequence: null }, usage: { output_tokens: 100, ...r.usage } }, { type: 'message_stop' });
  return ev.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
}

/** A client that gives these replies in turn, and the requests it was sent.
    The request for a conversation's name is answered apart from them, and so is
    the check for names: with those in `found`, or not at all when it is null. */
export function stub(replies: Reply[], title: string | null = 'Et navn', found: string[] | null = []) {
  const sent: any[] = [], named: any[] = [], checked: any[] = [];
  const client = new Anthropic({ apiKey: 'test', maxRetries: 0, baseURL: 'https://api.anthropic.test', fetch: async (_url: any, init: any) => {
    const body = JSON.parse(init.body);
    if (!body.stream) {
      const check = !!body.output_config?.format, say = check ? found && JSON.stringify({ identifiers: found }) : title;
      (check ? checked : named).push(body);
      return new Response(JSON.stringify(say == null ? { type: 'error', error: { type: 'x', message: 'no' } } : { id: 'msg_t', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: say }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 10 } }),
        { status: say == null ? 500 : 200, headers: { 'content-type': 'application/json' } });
    }
    sent.push(body);
    const r = replies[sent.length - 1];
    if (!r) throw new Error('the stub has no reply left');
    if ('status' in r) return new Response(JSON.stringify({ type: 'error', error: { type: 'x', message: 'no' } }), { status: r.status, headers: { 'content-type': 'application/json' } });
    return new Response(sse(r, sent.length), { headers: { 'content-type': 'text/event-stream' } });
  } });
  return { client, sent, named, checked };
}
