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
  terms: { no: 'Jeg godtar vilkårene, sjekker svarene og skriver ikke noe som viser hvem en elev er.', en: 'I accept the terms, will check the answers, and will not write anything that shows who a pupil is.' },
  termsMore: { no: 'Vilkår og personvern', en: 'Terms and privacy' },
  termsText: {
    no: ['Rådgiver er i beta. Det er en KI som svarer ut fra databasen til Poengkart, regelverket og offisielle nettsider. Den kan ta feil, så sjekk svarene før du bruker dem. Sjansene er prognoser og ikke løfter om plass. Inntakskontoret i fylket avgjør hvem som får plass.',
      'Tilgangen er personlig. Ikke skriv navn, fødselsnummer, diagnoser eller annet som kan vise hvem en elev er. Bruk Elev A, Elev B og så videre. Hvert spørsmål sjekkes før det lagres eller besvares, først på siden og så av KI-en, og stoppes hvis det ser ut til å vise hvem noen er. Sjekken finner ikke alt, så ansvaret er ditt.',
      'Poengkart lagrer e-postadressen din, navn, rolle, arbeidssted, når du sist var inne, og hvor mye bruken din har kostet. Samtalene lagres på kontoen din, slik at du finner dem igjen på andre maskiner. Du kan slette dem én og én eller alle på en gang. En samtale du ikke har skrevet i på et år, slettes av seg selv.',
      'Meldingene behandles av Anthropic, som lager modellen Claude, og blir lagret der i inntil 30 dager. De brukes ikke til å trene modeller. E-posten sendes gjennom Resend.',
      'Du kan slette kontoen din når du vil, under Konto. Da slettes alt Poengkart har lagret om deg.'],
    en: ['Advisor is a beta. It is an AI that answers from Poengkart’s database, the regulations and official websites. It can be wrong, so check its answers before you use them. The chances are forecasts and no promise of a place. The county’s admission office decides who gets one.',
      'Your access is personal. Do not write names, national identity numbers, diagnoses or anything else that shows who a pupil is. Use Pupil A, Pupil B and so on. Every question is checked before it is saved or answered, first on the page and then by the AI, and is stopped if it seems to show who somebody is. The check does not find everything, so the responsibility is yours.',
      'Poengkart stores your email address, name, role, workplace, when you were last here and what your use has cost. Your conversations are saved on your account, so that you find them again on another machine. You can delete them one by one or all at once. One you have not written in for a year is deleted by itself.',
      'Messages are processed by Anthropic, which makes the Claude model, and are kept there for up to 30 days. They are not used to train models. Mail is sent through Resend.',
      'You can delete your account at any time, under Account. That deletes everything Poengkart has stored about you.'],
  },
  joinGo: { no: 'Kom i gang', en: 'Get started' },
  joinBad: { no: 'Fyll ut navn, rolle og arbeidssted, og godta vilkårene.', en: 'Fill in name, role and workplace, and accept the terms.' },

  /* the conversation */
  hi: { no: n => `Hei, ${n}`, en: n => `Hi, ${n}` },
  hello: { no: 'Spør om sjanser, poenggrenser og regler for inntak, for én elev eller en hel klasse.', en: 'Ask about chances, thresholds and admission rules, for one pupil or a whole class.' },
  tryHead: { no: 'Eksempler du kan tilpasse', en: 'Examples you can adapt' },
  /* what each example is about, and the question itself */
  examples: {
    no: [['Realistiske skoler', 'En elev med snitt 3,8 vil gå elektro i Stavanger-området. Hvilke skoler er realistiske, og hva er et trygt tredjeønske?'],
      ['En hel klasse', 'Her er klassen min, uten navn. Hvem mangler et trygt ønske?\nA: 3,2, helse på Gand, bygg på Gand\nB: 4,4, studiespesialisering på St. Olav, idrett på Bryne\nC: 2,9, elektro på Godalen'],
      ['Snittet som trengs', 'Hvilket snitt trengs for 70 % sjanse på studiespesialisering ved hver av skolene i Oslo?'],
      ['Regler og frister', 'En elev i Rogaland vil søke med fortrinnsrett. Hvilken frist gjelder, og hva må skolen dokumentere?'],
      ['Utvikling', 'Hvor i Rogaland har poenggrensen for helse- og oppvekstfag steget mest siden 2022?'],
      ['Hvor sikre er prognosene', 'Hvor godt har prognosene truffet i Oslo de siste årene?']],
    en: [['Realistic schools', 'A pupil with an average of 3.8 wants electrical (elektro) in the Stavanger area. Which schools are realistic, and what is a safe third wish?'],
      ['A whole class', 'Here is my class, without names. Who lacks a safe wish?\nA: 3.2, health at Gand, construction at Gand\nB: 4.4, studiespesialisering at St. Olav, sports at Bryne\nC: 2.9, elektro at Godalen'],
      ['The average needed', 'What average gives a 70% chance of studiespesialisering at each school in Oslo?'],
      ['Rules and deadlines', 'A pupil in Rogaland will apply with fortrinnsrett. Which deadline applies, and what must the school document?'],
      ['Trends', 'Where in Rogaland has the threshold for health and childhood (helse- og oppvekstfag) risen most since 2022?'],
      ['How sure the forecasts are', 'How close have the forecasts been in Oslo in recent years?']],
  },
  ask: { no: 'Skriv et spørsmål', en: 'Write a question' },
  send: { no: 'Send spørsmålet', en: 'Send the question' },
  stop: { no: 'Stopp svaret', en: 'Stop the answer' },
  beta: { no: 'Beta', en: 'Beta' },
  betaText: { no: 'Rådgiver er ny og kan ta feil. Sjekk svarene før du bruker dem. Skriv aldri hvem en elev er: «Elev A med snitt 3,5» er nok.', en: 'Advisor is new and can make mistakes. Check its answers before you use them. Never write who a pupil is: “Pupil A with an average of 3.5” is enough.' },
  note: { no: 'Beta: Rådgiver kan ta feil. Sjekk svarene, og skriv aldri hvem en elev er.', en: 'Beta: Advisor can make mistakes. Check its answers, and never write who a pupil is.' },
  /* a question that shows who somebody is */
  names: { no: f => `Dette ser ut til å vise hvem noen er: ${f}. Spørsmålet er verken lagret eller besvart.`, en: f => `This seems to show who somebody is: ${f}. The question was neither saved nor answered.` },
  namesSchool: { no: 'Er det en skole, skriv «vgs» bak navnet.', en: 'If it is a school, write “vgs” after the name.' },
  namesSwap: { no: n => n ? `Skriv ${n} i stedet` : 'Ta det bort', en: n => n ? `Write ${n} instead` : 'Take it out' },
  pupil: { no: 'Elev', en: 'Pupil' },
  namesTitle: { no: 'Navnet ser ut til å vise hvem noen er. Velg et annet.', en: 'The name seems to show who somebody is. Choose another.' },
  fresh: { no: 'Ny samtale', en: 'New conversation' },
  talk: { no: 'Samtalen', en: 'The conversation' },
  you: { no: 'Du spurte', en: 'You asked' },
  copy: { no: 'Kopier svaret', en: 'Copy the answer' },
  copied: { no: 'Kopiert', en: 'Copied' },
  edit: { no: 'Endre spørsmålet', en: 'Change the question' },
  editing: { no: 'Du endrer et spørsmål. Svarene etter det blir borte.', en: 'You are changing a question. The answers after it will go.' },
  cancel: { no: 'Avbryt', en: 'Cancel' },
  again: { no: 'Svar på nytt', en: 'Answer again' },
  down: { no: 'Gå til slutten', en: 'Go to the end' },
  thinking: { no: 'Tenker', en: 'Thinking' },
  reading: { no: 'Leser det som ble funnet', en: 'Reading what was found' },
  writing: { no: 'Skriver svaret', en: 'Writing the answer' },
  secs: { no: n => `${n} s`, en: n => `${n} s` },
  how: { no: n => n === 1 ? 'Bygger på ett oppslag' : `Bygger på ${n} oppslag`, en: n => n === 1 ? 'Based on one look-up' : `Based on ${n} look-ups` },
  steps: {
    no: { query_database: 'Spør databasen', find_programmes: 'Finner skoler', school_details: 'Slår opp skolen', check_wishes: 'Regner ut sjansene', average_needed: 'Regner ut snittet som trengs',
      county_info: 'Ser hvordan fylket tar inn', find_rules: 'Leser regelverket', private_schools: 'Ser på privatskolene', on_screen: 'Ser på ønskelisten din', set_wish_list: 'Fyller ut ønskene', web_fetch: 'Leser en offisiell side' } as Record<string, string>,
    en: { query_database: 'Asking the database', find_programmes: 'Finding schools', school_details: 'Looking up the school', check_wishes: 'Working out the chances', average_needed: 'Working out the average needed',
      county_info: 'Seeing how the county admits', find_rules: 'Reading the regulations', private_schools: 'Looking at private schools', on_screen: 'Reading your wish list', set_wish_list: 'Filling in the wishes', web_fetch: 'Reading an official page' } as Record<string, string>,
  },

  /* the saved conversations */
  talks: { no: 'Samtaler', en: 'Conversations' },
  talksNone: { no: 'Her finner du igjen samtalene dine.', en: 'Your conversations will be here.' },
  talksFind: { no: 'Søk i samtalene', en: 'Search the conversations' },
  talksNoHit: { no: 'Ingen samtaler passer.', en: 'No conversations match.' },
  when: { no: ['I dag', 'I går', 'Siste 7 dager', 'Siste 30 dager'], en: ['Today', 'Yesterday', 'Last 7 days', 'Last 30 days'] },
  more: { no: n => `Valg for «${n}»`, en: n => `Options for “${n}”` },
  rename: { no: 'Gi nytt navn', en: 'Rename' },
  renameLabel: { no: 'Nytt navn på samtalen', en: 'New name for the conversation' },
  drop: { no: 'Slett', en: 'Delete' },
  dropSure: { no: 'Ja, slett samtalen', en: 'Yes, delete it' },
  dropAll: { no: 'Slett alle samtalene', en: 'Delete all conversations' },
  dropAllSure: { no: 'Ja, slett alle samtalene', en: 'Yes, delete all conversations' },
  dropped: { no: 'Samtalene er slettet.', en: 'The conversations are deleted.' },
  answering: { no: 'svarer nå', en: 'answering now' },

  /* the monthly credit */
  used: { no: (p, d) => `Du har brukt ${p} % av kvoten din denne måneden. Den fylles på ${d}.`, en: (p, d) => `You have used ${p}% of this month’s credit. It is filled up on ${d}.` },
  wishesSet: { no: n => n === 1 ? 'Ett ønske ligger nå i ønskelisten på Kart og Liste.' : `${n} ønsker ligger nå i ønskelisten på Kart og Liste.`, en: n => n === 1 ? 'One wish is now in the wish list on Map and List.' : `${n} wishes are now in the wish list on Map and List.` },
  undo: { no: 'Angre', en: 'Undo' },
  undone: { no: 'Ønskelisten er som før.', en: 'The wish list is as it was.' },
  retry: { no: 'Spør igjen', en: 'Ask again' },
  stopped: { no: 'Du stoppet svaret.', en: 'You stopped the answer.' },
  full: { no: 'Samtalen er blitt lang. Start en ny for neste spørsmål.', en: 'This conversation has grown long. Start a new one for the next question.' },
  errors: {
    no: { toolong: 'Meldingen er for lang. Del den i to.', busy: 'Det er stor pågang hos KI-tjenesten nå. Prøv igjen om litt.', rate: 'Du har spurt mye på kort tid. Vent noen minutter.',
      credit: 'Kvoten din for denne måneden er brukt opp. Den fylles på den første i neste måned. Be den som inviterte deg om mer hvis du trenger det før.', gone: 'Samtalen finnes ikke lenger. Start en ny.', month: 'Budsjettet for denne måneden er brukt opp. Rådgiver åpner igjen den første i neste måned.', refused: 'Rådgiver kan ikke svare på dette. Prøv å spørre på en annen måte.',
      long: 'Svaret ble for langt til å fullføres. Prøv å dele opp spørsmålet.', setup: 'Rådgiver er ikke satt opp ennå.', full: 'Samtalen er for lang. Start en ny.', net: 'Fikk ikke kontakt. Sjekk nettet og prøv igjen.', error: 'Noe gikk galt. Prøv igjen.' } as Record<string, string>,
    en: { toolong: 'The message is too long. Split it in two.', busy: 'The AI service is busy. Try again shortly.', rate: 'You have asked a lot in a short time. Wait a few minutes.',
      credit: 'Your credit for this month is used up. It is filled up on the first of next month. Ask the person who invited you for more if you need it sooner.', gone: 'The conversation is no longer there. Start a new one.', month: 'This month’s budget is spent. Advisor opens again on the first of next month.', refused: 'Advisor cannot answer this. Try asking in another way.',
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
  spent: { no: (a, b) => `Alle til sammen har brukt ${a} av ${b} dollar denne måneden. 1 dollar holder til omtrent 700 spørsmål.`, en: (a, b) => `Everybody together has used ${a} of ${b} dollars this month. 1 dollar lasts for about 700 questions.` },
  colWho: { no: 'Hvem', en: 'Who' },
  colSeen: { no: 'Sist inne', en: 'Last here' },
  colAsked: { no: 'Spørsmål', en: 'Questions' },
  colUsd: { no: 'Denne måneden', en: 'This month' },
  ofCredit: { no: (a, b) => `${a} av ${b} dollar`, en: (a, b) => `${a} of ${b} dollars` },
  credit: { no: 'Endre kvoten', en: 'Change the credit' },
  creditLabel: { no: 'Dollar i måneden', en: 'Dollars a month' },
  creditBad: { no: n => `Skriv et beløp mellom 0 og ${n} dollar.`, en: n => `Type an amount between 0 and ${n} dollars.` },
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
