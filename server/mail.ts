/* The two mails the rådgiver view sends: the invitation and the sign-in code.
   Resend delivers them, as it does the feedback form's (api/feedback.js), but
   from another account, where poengkart.no is verified. Resend's
   shared onboarding@resend.dev address reaches the account's owner only, so
   inviting others takes a sender on poengkart.no (RADGIVER_FROM). That address
   has no mailbox, so an answer goes to RADGIVER_REPLY_TO. */
export type Lang = 'no' | 'en';
export type Mail = { subject: string; text: string };

export function inviteMail(lang: Lang, email: string, origin: string, admin = false): Mail {
  // the address goes after the #, which no server is ever sent
  const link = `${origin}/radgiver#e=${encodeURIComponent(email)}`;
  return lang === 'en' ? {
    subject: 'You are invited to Rådgiver on Poengkart',
    text: `Hi,

You have been invited to Rådgiver on Poengkart, a tool for counsellors, head teachers and managers in schools and in municipal and county education departments.

You can ask about poenggrenser, forecasts and the chances of a place at every school on Poengkart, for one pupil or a whole class. The answers come from Poengkart's own database and from the official sources.

Open ${link}
and sign in with this address (${email}). You will be sent a code. There is no password.${admin ? '\n\nYou are also an administrator: under "Invitations" you can invite others and set how much each of them can use in a month.' : ''}

Rådgiver is a beta: it can make mistakes, so check its answers before you use them. Never write a pupil's name or anything else that shows who the pupil is. "Pupil A with an average of 3.5" is fine.

The invitation is for you alone. If you did not expect it, you can ignore this mail.

Poengkart`,
  } : {
    subject: 'Du er invitert til Rådgiver på Poengkart',
    text: `Hei!

Du er invitert til Rådgiver på Poengkart, et verktøy for rådgivere, rektorer og ledere i skolen og i utdanningsavdelingene i kommuner og fylker.

Her kan du spørre om poenggrenser, prognoser og sjansen for plass ved alle skolene på Poengkart, for én elev eller en hel klasse. Svarene bygger på databasen til Poengkart og på de offisielle kildene.

Åpne ${link}
og logg inn med denne e-postadressen (${email}). Du får tilsendt en kode. Du trenger ikke noe passord.${admin ? '\n\nDu er også administrator: Under «Invitasjoner» kan du invitere andre og bestemme hvor mye hver av dem kan bruke i måneden.' : ''}

Rådgiver er i beta og kan ta feil, så sjekk svarene før du bruker dem. Skriv aldri navn eller annet som viser hvem en elev er. «Elev A med snitt 3,5» er greit.

Invitasjonen er personlig. Hvis du ikke ventet den, kan du se bort fra denne e-posten.

Hilsen Poengkart`,
  };
}

export const codeMail = (lang: Lang, code: string): Mail => lang === 'en' ? {
  subject: `${code} is your Poengkart code`,
  text: `Your code is ${code}\n\nType it on the page where you asked for it. It works for ten minutes, once.\n\nIf you did not ask for a code, you can ignore this mail. Never give the code to anyone.\n\nPoengkart`,
} : {
  subject: `${code} er koden din til Poengkart`,
  text: `Koden din er ${code}\n\nSkriv den inn på siden der du ba om den. Den virker i ti minutter, og bare én gang.\n\nHvis du ikke har bedt om en kode, kan du se bort fra denne e-posten. Gi aldri koden til andre.\n\nHilsen Poengkart`,
};

/** Send, and say whether the provider took it. On a developer's machine
    without a key the mail is printed instead. */
export async function send(to: string, m: Mail): Promise<boolean> {
  const key = process.env.INVITES_RESEND_API_KEY;
  if (!key) {
    if (process.env.VERCEL) { console.error('[radgiver] INVITES_RESEND_API_KEY is not set'); return false; }
    console.log(`\n--- mail to ${to} ---\n${m.subject}\n\n${m.text}\n---`);
    return true;
  }
  const replyTo = (process.env.RADGIVER_REPLY_TO || '').trim();
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: process.env.RADGIVER_FROM || process.env.FEEDBACK_FROM || 'Poengkart <onboarding@resend.dev>', to: [to], ...(replyTo ? { reply_to: replyTo } : {}), ...m }) });
    if (!r.ok) console.error('[radgiver] mail', r.status, (await r.text()).slice(0, 200).replace(/\S+@\S+/g, '…'));
    return r.ok;
  } catch (e) { console.error('[radgiver] mail', (e as Error).name); return false; }
}
