/* Prints conversations from poengkart.no, to find faults in the answers
   (docs/radgiver.md, «Reading conversations to improve the answers»).

     npm run chats                         the list, newest first
     npm run chats -- <who> <id> [--all]   one conversation; --all: with every tool result

   They are somebody's conversations: nothing here writes them to a file. */
const [who, id] = process.argv.slice(2).filter(a => !a.startsWith('--')), all = process.argv.includes('--all');
const r = await fetch(`${process.env.RADGIVER_SITE || 'https://poengkart.no'}/api/radgiver`, { method: 'POST',
  // where a proxy adds the key, what stands here is replaced
  headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.CHATBOT_REVIEW_KEY || 'added-by-the-proxy'}` },
  body: JSON.stringify({ do: 'review', who, id }) });
const j: any = await r.json().catch(() => ({}));
if (!r.ok) { console.error(r.status === 401 ? 'The key is missing or no longer valid.' : `${r.status} ${j.error || ''}`); process.exit(1); }
if (!id) for (const t of j.talks) console.log(`${t.at.slice(0, 16).replace('T', ' ')}  ${t.who} ${t.id}  ${t.owner ? 'owner' : t.role}  ${t.title}`);
else for (const [i, t] of j.turns.entries()) {
  console.log(`\n## ${t.ask}\n\n[${t.steps.map((s: any) => `${s.n}${s.w ? `: ${s.w}` : ''}`).join(' | ')}]${t.error ? ` ERROR ${t.error}` : ''}\n\n${t.text}`);
  if (all) console.log(JSON.stringify(j.history.slice(t.at, j.turns[i + 1]?.at), null, 1));
}
export {};
