/* The words of the rådgiver view, apart from the rest (i18n.ts) because only
   those who open it fetch them. The vocabulary is CONTEXT.md's. */
import { S } from './state';

export const TX = {
  title: { no: 'Rådgiver', en: 'Advisor' },
  loading: { no: 'Henter …', en: 'Loading …' },
  back: { no: 'Tilbake til samtalen', en: 'Back to the conversation' },

  /* signing in */
  inLead: { no: 'For rådgivere, rektorer og ledere i skolen og i kommuner og fylker. Du må være invitert.', en: 'For counsellors, head teachers and managers in schools and in municipalities and counties. You need an invitation.' },
  inEmail: { no: 'E-postadressen du ble invitert med', en: 'The email address you were invited with' },
  inSend: { no: 'Send meg en kode', en: 'Send me a code' },
  inBadEmail: { no: 'Skriv en hel e-postadresse, for eksempel navn@skole.no.', en: 'Type a full email address, such as name@school.no.' },
  codeSent: { no: e => `Hvis ${e} er invitert, kommer det en e-post med en kode på seks sifre i løpet av et minutt. Se også i søppelposten.`, en: e => `If ${e} is invited, a mail with a six-digit code arrives within a minute. Check your junk mail too.` },
  codeLabel: { no: 'Koden fra e-posten', en: 'The code from the mail' },
  codeGo: { no: 'Logg inn', en: 'Sign in' },
  codeBad: { no: 'Koden stemmer ikke, eller den er for gammel. Prøv igjen, eller be om en ny.', en: 'The code is wrong or too old. Try again, or ask for a new one.' },
  codeAgain: { no: 'Send en ny kode', en: 'Send a new code' },
  codeOther: { no: 'Bruk en annen adresse', en: 'Use another address' },

  /* the first visit */
  joinHead: { no: 'Velkommen', en: 'Welcome' },
  joinLead: { no: 'Fortell hvem du er, så er du i gang.', en: 'Tell us who you are, and you are ready.' },
  name: { no: 'Navn', en: 'Name' },
  role: { no: 'Rolle', en: 'Role' },
  rolePick: { no: 'Velg rolle', en: 'Choose a role' },
  roles: {
    no: { radgiver: 'Rådgiver', rektor: 'Rektor', leder: 'Avdelingsleder eller annen leder i skolen', kommune: 'Ansatt i kommunen', fylke: 'Ansatt i fylkeskommunen', annet: 'Annet' },
    en: { radgiver: 'Counsellor', rektor: 'Head teacher', leder: 'Head of department or other school manager', kommune: 'Municipal employee', fylke: 'County employee', annet: 'Other' },
  },
  work: { no: 'Arbeidssted', en: 'Workplace' },
  terms: { no: 'Jeg godtar vilkårene og skriver ikke navn eller fødselsnummer på elever.', en: 'I accept the terms and will not write pupils’ names or national identity numbers.' },
  termsMore: { no: 'Vilkår og personvern', en: 'Terms and privacy' },
  termsText: {
    no: ['Rådgiver er en KI som svarer ut fra databasen til Poengkart og offisielle nettsider. Den kan ta feil. Sjansene er prognoser og ikke løfter om plass. Inntakskontoret i fylket avgjør hvem som får plass.',
      'Tilgangen er personlig. Ikke skriv navn, fødselsnummer, diagnoser eller annet som kan vise hvem en elev er. Bruk A, B og C.',
      'Poengkart lagrer e-postadressen din, navn, rolle, arbeidssted, når du sist var inne, og hvor mye bruken din har kostet. Samtalene lagres ikke hos Poengkart. De ligger i nettleserfanen til du lukker den eller starter en ny samtale.',
      'Meldingene behandles av Anthropic, som lager modellen Claude, og blir lagret der i inntil 30 dager. De brukes ikke til å trene modeller. E-posten sendes gjennom Resend.',
      'Du kan slette kontoen din når du vil, under Konto. Da slettes alt Poengkart har lagret om deg.'],
    en: ['Advisor is an AI that answers from Poengkart’s database and official websites. It can be wrong. The chances are forecasts and no promise of a place. The county’s admission office decides who gets one.',
      'Your access is personal. Do not write names, national identity numbers, diagnoses or anything else that shows who a pupil is. Use A, B and C.',
      'Poengkart stores your email address, name, role, workplace, when you were last here and what your use has cost. Conversations are not stored by Poengkart. They stay in the browser tab until you close it or start a new one.',
      'Messages are processed by Anthropic, which makes the Claude model, and are kept there for up to 30 days. They are not used to train models. Mail is sent through Resend.',
      'You can delete your account at any time, under Account. That deletes everything Poengkart has stored about you.'],
  },
  joinGo: { no: 'Kom i gang', en: 'Get started' },
  joinBad: { no: 'Fyll ut navn, rolle og arbeidssted, og godta vilkårene.', en: 'Fill in name, role and workplace, and accept the terms.' },

  /* the conversation */
  hello: { no: 'Spør om sjanser, poenggrenser og regler for inntak, for én elev eller en hel klasse.', en: 'Ask about chances, thresholds and admission rules, for one pupil or a whole class.' },
  tryHead: { no: 'Trykk på et eksempel for å tilpasse det', en: 'Press an example to adapt it' },
  examples: {
    no: ['En elev med snitt 3,8 vil gå elektro i Stavanger-området. Hvilke skoler er realistiske, og hva er et trygt tredjeønske?',
      'Hvilket snitt trengs for 70 % sjanse på studiespesialisering ved hver av skolene i Oslo?',
      'Her er klassen min, uten navn. Hvem mangler et trygt ønske?\nA: 3,2, helse på Gand, bygg på Gand\nB: 4,4, studiespesialisering på St. Olav, idrett på Bryne\nC: 2,9, elektro på Godalen',
      'Hvor i Rogaland har poenggrensen for helse- og oppvekstfag steget mest siden 2022?',
      'Hvor godt har prognosene truffet i Oslo de siste årene?',
      'Hvordan virker inntaksområdene i Vestland, og hvilke frister gjelder i år?'],
    en: ['A pupil with an average of 3.8 wants electrical (elektro) in the Stavanger area. Which schools are realistic, and what is a safe third wish?',
      'What average gives a 70% chance of studiespesialisering at each school in Oslo?',
      'Here is my class, without names. Who lacks a safe wish?\nA: 3.2, health at Gand, construction at Gand\nB: 4.4, studiespesialisering at St. Olav, sports at Bryne\nC: 2.9, elektro at Godalen',
      'Where in Rogaland has the threshold for health and childhood (helse- og oppvekstfag) risen most since 2022?',
      'How close have the forecasts been in Oslo in recent years?',
      'How do the intake areas in Vestland work, and which deadlines apply this year?'],
  },
  ask: { no: 'Skriv et spørsmål', en: 'Write a question' },
  send: { no: 'Send spørsmålet', en: 'Send the question' },
  stop: { no: 'Stopp svaret', en: 'Stop the answer' },
  note: { no: 'KI kan ta feil. Sjekk det som er viktig. Ikke skriv navn eller fødselsnummer på elever.', en: 'AI can be wrong. Check what matters. Do not write pupils’ names or national identity numbers.' },
  fresh: { no: 'Ny samtale', en: 'New conversation' },
  you: { no: 'Du spurte', en: 'You asked' },
  copy: { no: 'Kopier svaret', en: 'Copy the answer' },
  copied: { no: 'Kopiert', en: 'Copied' },
  sources: { no: 'Kilder', en: 'Sources' },
  thinking: { no: 'Tenker …', en: 'Thinking …' },
  steps: {
    no: { query_database: 'Spør databasen …', find_programmes: 'Finner skoler …', school_details: 'Slår opp skolen …', check_wishes: 'Regner ut sjansene …', average_needed: 'Regner ut snittet …',
      county_info: 'Ser på reglene i fylket …', private_schools: 'Ser på privatskolene …', on_screen: 'Ser på ønskelisten din …', set_wish_list: 'Fyller ut ønskene …', web_search: 'Søker på offisielle sider …', web_fetch: 'Leser en offisiell side …' } as Record<string, string>,
    en: { query_database: 'Asking the database …', find_programmes: 'Finding schools …', school_details: 'Looking up the school …', check_wishes: 'Working out the chances …', average_needed: 'Working out the average …',
      county_info: 'Reading the county’s rules …', private_schools: 'Looking at private schools …', on_screen: 'Reading your wish list …', set_wish_list: 'Filling in the wishes …', web_search: 'Searching official sites …', web_fetch: 'Reading an official page …' } as Record<string, string>,
  },
  wishesSet: { no: n => n === 1 ? 'Ett ønske ligger nå i ønskelisten på Kart og Liste.' : `${n} ønsker ligger nå i ønskelisten på Kart og Liste.`, en: n => n === 1 ? 'One wish is now in the wish list on Map and List.' : `${n} wishes are now in the wish list on Map and List.` },
  undo: { no: 'Angre', en: 'Undo' },
  undone: { no: 'Ønskelisten er som før.', en: 'The wish list is as it was.' },
  retry: { no: 'Spør igjen', en: 'Ask again' },
  stopped: { no: 'Du stoppet svaret.', en: 'You stopped the answer.' },
  full: { no: 'Samtalen er blitt lang. Start en ny for neste spørsmål.', en: 'This conversation has grown long. Start a new one for the next question.' },
  errors: {
    no: { idnumber: 'Meldingen ser ut til å ha et fødselsnummer. Ta det bort før du sender.', toolong: 'Meldingen er for lang. Del den i to.', busy: 'Det er stor pågang hos KI-tjenesten nå. Prøv igjen om litt.', rate: 'Du har spurt mye på kort tid. Vent noen minutter.',
      day: 'Du har brukt opp det du kan spørre om i dag. Prøv igjen i morgen.', month: 'Budsjettet for denne måneden er brukt opp. Rådgiver åpner igjen den første i neste måned.', refused: 'Rådgiver kan ikke svare på dette. Prøv å spørre på en annen måte.',
      long: 'Svaret ble for langt til å fullføres. Prøv å dele opp spørsmålet.', setup: 'Rådgiver er ikke satt opp ennå.', full: 'Samtalen er for lang. Start en ny.', net: 'Fikk ikke kontakt. Sjekk nettet og prøv igjen.', error: 'Noe gikk galt. Prøv igjen.' } as Record<string, string>,
    en: { idnumber: 'The message seems to hold a national identity number. Remove it before you send.', toolong: 'The message is too long. Split it in two.', busy: 'The AI service is busy. Try again shortly.', rate: 'You have asked a lot in a short time. Wait a few minutes.',
      day: 'You have used up today’s questions. Try again tomorrow.', month: 'This month’s budget is spent. Advisor opens again on the first of next month.', refused: 'Advisor cannot answer this. Try asking in another way.',
      long: 'The answer grew too long to finish. Try splitting the question.', setup: 'Advisor is not set up yet.', full: 'The conversation is too long. Start a new one.', net: 'No connection. Check your network and try again.', error: 'Something went wrong. Try again.' } as Record<string, string>,
  },

  /* account */
  account: { no: 'Konto', en: 'Account' },
  signedAs: { no: e => `Du er logget inn som ${e}.`, en: e => `You are signed in as ${e}.` },
  save: { no: 'Lagre endringene', en: 'Save the changes' },
  saved: { no: 'Lagret', en: 'Saved' },
  signOut: { no: 'Logg ut', en: 'Sign out' },
  forget: { no: 'Slett kontoen min', en: 'Delete my account' },
  forgetSure: { no: 'Ja, slett kontoen og alt som er lagret om meg', en: 'Yes, delete the account and everything stored about me' },

  /* the owner's panel */
  members: { no: 'Invitasjoner', en: 'Invitations' },
  inviteLabel: { no: 'E-postadressen til den du vil invitere', en: 'Email address of the person to invite' },
  inviteGo: { no: 'Send invitasjon', en: 'Send invitation' },
  invited: { no: e => `Invitasjonen er sendt til ${e}.`, en: e => `The invitation was sent to ${e}.` },
  inviteFail: { no: e => `${e} er invitert, men e-posten ble ikke sendt. Sjekk at poengkart.no er bekreftet hos Resend, eller gi beskjed selv.`, en: e => `${e} is invited, but the mail was not sent. Check that poengkart.no is verified with Resend, or tell them yourself.` },
  spent: { no: (a, b) => `Brukt denne måneden: ${a} av ${b} dollar.`, en: (a, b) => `Spent this month: ${a} of ${b} dollars.` },
  colWho: { no: 'Hvem', en: 'Who' },
  colSeen: { no: 'Sist inne', en: 'Last here' },
  colAsked: { no: 'Spørsmål', en: 'Questions' },
  colUsd: { no: 'Dollar', en: 'Dollars' },
  notYet: { no: 'Har ikke logget inn ennå', en: 'Has not signed in yet' },
  resend: { no: 'Send på nytt', en: 'Send again' },
  revoke: { no: 'Fjern tilgangen', en: 'Remove access' },
  revokeSure: { no: 'Ja, fjern tilgangen', en: 'Yes, remove access' },
} satisfies Record<string, { no: any; en: any }>;

type Key = keyof typeof TX;
/** A string of this view in the reader's language. */
export function tx<K extends Key>(k: K, ...a: any[]): typeof TX[K]['no'] extends (...x: any[]) => infer R ? R : typeof TX[K]['no'] {
  const v: any = TX[k][S.lang === 'en' ? 'en' : 'no'];
  return typeof v === 'function' ? v(...a) : v;
}
