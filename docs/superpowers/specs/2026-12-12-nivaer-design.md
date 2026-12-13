# Nivåer, lagret XP og streak per økt — design

> **Endret 13.12.2026 (Eivind):** alle starter på null ved nivåstarten. Prestasjoner teller bare økter fra startuka, så det finnes ingen oppstart (`levelOpening`) og ingen velkomst. Prestasjonene gir mer, siden de bare kommer én gang: 500, 1 000, 2 500, 5 000 eller 10 000 XP, etter hvor lang tid de tar. Avsnittene under er rettet etter dette.

## Hvorfor

Eivind vil ha noe som holder motivasjonen oppe over tid, slik streaken gjør for uka: et nivåsystem der du samler XP og går opp i nivå. XP skal først og fremst dytte mot **ukesmålet** og mot å **bli sterkere eller raskere**, og i tillegg belønne økta, hvor lenge den varte og hvor mye som ble gjort.

Underveis ble to prinsipper tydelige:
- **Opptjent er opptjent.** XP som er vunnet, skal aldri endres av at målene endres, at en gammel økt redigeres eller at XP-tallene justeres senere. Derfor lagres XP i databasen når økta fullføres.
- **Endrer du målene, skal det ikke endre det du alt har oppnådd.** I dag kan en målendring midt i uka gjøre en nådd uke unådd, for både streak og XP. Derfor låses ukas mål etter første økt, og streaken teller økter i stedet for ukesmål.

Streaken og XP får hver sin jobb:
- **Streaken** handler om å møte opp: antall økter du har satt for uka.
- **Ukesmålet** (sett, minutter, km) er det som gir mest XP.

Appen har to brukere med ulik trening (styrke og kondisjon), så XP skal være så rettferdig som mulig mellom dem. Det er privat nå, men en toppliste kan komme senere, og da må tallene tåle å sammenlignes.

Prestasjonene finnes allerede på Statistikk, men Eivind ser sjelden på dem og glemmer at han har fått dem. De følger dessuten årsfilteret, så merker kan se tapt ut. Nivåsystemet tar dem med: de gir XP, får dato og feires når de oppnås.

Skissene ble laget i nettleseren. Eivind valgte:
- **Etter økta:** et fullskjermøyeblikk som speiler nedtellingen ved start (C), og et panel på øktsiden som viser hva økta ga (A).
- **Forsiden:** et lite merke i headeren (A), med ring og «Nivå 12», uten «XP igjen».
- **Farge:** appens eksisterende grønne, den samme som «mål nådd».
- **Trykk på merket:** en egen «Nivå»-side med prestasjonene flyttet dit (A).
- **Ny prestasjon:** som et kort i øyeblikket etter økta (A).

## Hva

Arbeidet har tre deler som bygges i denne rekkefølgen:
1. Streak per økt og låste ukesmål. Dette står på egne bein og endrer noe Eivind bruker hver dag.
2. Lagret XP.
3. Nivåene i appen: merket, øyeblikket etter økta, «Opptjent»-panelet og Nivå-siden.

### Del 1: Streak per økt

- **En uke teller** når du har fullført minst så mange økter som «økter per uke» i ukas mål. Bare økter med minst ett telt sett teller, samme regel som for XP. Sett, minutter og km påvirker ikke streaken.
- **Gamle uker** vurderes mot «økter per uke» i målhistorikken (`goalsForWeek`), som i dag. Streaken regnes om fra hele historikken med den nye regelen. For Eivind blir den 7 uker (5 økter hver uke siden 26. oktober), mot 2 i dag.
- **Uten antall økter** (`sessionsPerWeek` 0) finnes det ingen streak. Panelet på forsiden sier da «Sett antall økter per uke for å starte en streak. Sett opp ›», og «Sett opp» åpner målinnstillingene.
- **Kjeden på forsiden** fylles med økter mot antallet («3 av 5 økter») i stedet for fremdrift mot ukesmålet.
- **Feiringen** av en ny uke på rad (`lift-streak-celebrated`) skjer når antallet økter nås.
- **Streakarket** ([StreakInfoSheet.vue](../../../src/components/StreakInfoSheet.vue)) får nye regler:
  - «Fullfør **antall økter du har satt for uka** innen søndag, så øker streaken med én.»
  - «Alle økter med noe logget teller, både styrke og kondisjon.»
  - «Har du færre økter enn målet når uka er over, starter streaken på nytt.»
- **Streakprestasjonene** (3, 5, 10, 15 og 30 uker) får tekst om økter, for eksempel «Alle øktene fullført tre uker på rad».

### Del 1: Ukesmålene låses etter første økt

- **Endringer gjelder med en gang**, til du har fullført ukas første økt. Etter det gjelder endringer fra neste uke. Du kan altså planlegge uka på mandag før du trener.
- Låsen gjelder alt i ukesmålet: «økter per uke», sett per muskelgruppe, minutter og km.
- **Første gang** mål settes (ingen mål fra før), gjelder de med en gang, også midt i uka. Det samme gjelder «økter per uke» når den var 0: å slå på streaken venter ikke til neste uke.
- Ingen eksisterende data trenger flytting. Eivind har 5 økter per uke i hele målhistorikken, og samboeren har ingen økter ennå.
- **Målinnstillingene** sier det når låsen gjelder. Over lagre-knappen står «Du har trent denne uka, så endringene gjelder fra mandag (uke 51)». Etter lagring viser innstillingene de nye målene, mens Ukesmål-siden, forsiden og aktiv økt bruker denne ukas mål ut uka.
- Med låsen kan en nådd uke aldri bli unådd av en målendring, så streaken kan fortsatt regnes fra historikken uten egen lagring.

### Del 2: Hva som gir XP

Alle tall står samlet i én konstantblokk. En time styrke og en time kondisjon gir begge omtrent 1 000 XP.

| Kilde | XP |
|---|---|
| Fullført økt | 100 |
| Hvert minutt av økta (`duration`, maks 180) | 5 |
| Hvert telte styrkesett (`isSetCounted`) | 30 |
| Hvert minutt kondisjon (telte sett, maks 180 per økt) | 10 |
| Ny rekord | 100 |
| Hvert delmål i ukesmålet nådd | 250 |
| Hele ukesmålet nådd | 75 per sett i målet |
| Prestasjon | 500, 1 000, 2 500, 5 000 eller 10 000 etter hvor lang tid den tar |

- **En tom økt gir ingenting.** En fullført økt uten telte sett (styrke eller kondisjon) gir ikke XP og teller ikke mot prestasjonene. «Fullfør økt» kan i dag lagre en økt der `cleanupSessionData` har fjernet alt.
- **Sett, ikke kilo.** Styrke regnes i sett fordi kilo favoriserer tunge øvelser, og ukesmålet teller allerede sett. Kondisjon regnes i minutter. 3 minutter kondisjon er verdt ett sett.
- **Ukesmålet er den største kilden.** En full uke for Eivind (mål på 79 sett) gir omtrent 7 400 XP fra målet og 4 700 fra fem økter. Bonusen for hele uka vokser med målet, så lave mål gir lav bonus.
  - Kondisjonsmål regnes om til sett: minuttmål / 3, og km-mål × 2 (1 km ≈ 6 minutter).
  - Uka vurderes med `evaluateWeek` mot ukas (låste) mål.
- **Rekord** betyr å slå et tidligere resultat på samme øvelse. Første gang en øvelse logges, er ikke en rekord.
  - Styrke: tyngste sett i økta (`setProgressKg`) over tidligere beste, samme regel som PR i [SessionDetails.vue](../../../src/views/SessionDetails.vue).
  - Kondisjon, per øvelse. Rekord er én av disse:
    - lengste distanse for en aktivitet (alle rundene av én øvelse i én økt, som i `collectCardioActivities`);
    - lengste tid for en aktivitet, så aktiviteter uten distanse (fotball, spinning) også kan gi rekord;
    - raskeste runde på minst 400 m. Det er samme regel som rekordflisa for tempo på øvelsessiden (`cardioRecords`, `MIN_PACE_DISTANCE_M`), så XP og siden er enige.
  - Høyst én rekord per øvelse per økt.
  - Tidligere beste regnes over **hele** historikken, også fra før startdatoen.

### Del 2: XP lagres på økta

- **En ny kolonne `xp` (JSONB) på `workout_sessions`** holder det økta tjente: postene (økt, tid, sett, kondisjon, hver rekord, hvert delmål, hele ukesmålet) og prestasjonene den låste opp, med id og XP. Kolonnen kommer i `supabase-setup/17_session_xp.sql`, som Eivind kjører selv.
- **XP regnes på telefonen når økta fullføres**, og lagres sammen med resten av økta gjennom køen som allerede finnes (`pendingChanges`, IndexedDB-snapshotet og `writeSessionRow`). Fullføring uten nett virker som i dag.
- **Når biblioteket ikke er lastet**, er muskelgruppene ukjente og mål-XP kan ikke regnes. Da lagres økta uten `xp`, og XP regnes og lagres med en gang biblioteket er lastet. Det gjelder også økter som er fullført på en enhet med en eldre versjon av appen. Økter uten `xp` fra startdatoen og senere fylles ut i datorekkefølge.
- **Delmål og hele ukesmålet** gis til økta som gjør dem nådd. Et mål som alt er lagret på en annen økt samme uke, gis ikke igjen.
- **Lagret XP endres aldri** av målendringer, redigering eller nye XP-tall.
- **Fullføres en økt på nytt** (gjenopptatt), regnes økta sin egen XP på nytt. Mål og prestasjoner som er lagret på andre økter, regnes ikke dobbelt.
- **Sletter du en økt**, forsvinner XP-en og prestasjonene som var lagret på den. Ellers kunne man fullført og slettet økter for å samle XP. Et mål eller en prestasjon som forsvinner slik, kan tjenes igjen av en senere økt.
- **Totalen** er summen av `xp` på alle øktene.

### Del 2: Nivåer

- Nivå 2 koster 1 500 XP, og hvert nivå etter det koster 500 XP mer enn det forrige (nivå *k* → *k*+1 koster 1 000 + 500·*k*).
- Med Eivinds tempo gir det rundt nivå 5–6 etter første uke, rundt nivå 40 etter et år (da tar et nivå 2–3 uker), og nivå 50 etter halvannet år.
- *(Mitt valg)* Navn per ti nivåer, vist under nivået på Nivå-siden: 1–9 «Nybegynner», 10–19 «Mosjonist», 20–29 «Dedikert», 30–39 «Erfaren», 40–49 «Veteran», 50+ «Legende».

### Del 2: Start på nivå 1

- Hver bruker har en **startdato**: mandagen i uka der appen med nivåer først åpnes for dem. Bare økter fra startdatoen får `xp`. Siden startdatoen er en mandag, teller hele den første uka.
- Startdatoen lagres én gang i `user_metadata` som `levelStart` («YYYY-MM-DD»). **Alle starter på null der:** prestasjoner teller bare økter fra startuka, så de gamle merkene må tas igjen. En rekord må fortsatt slå alle tidligere økter, også de fra før start.
- Startdatoen settes av den første enheten som åpner appen. Datoen i Supabase gjelder alltid, så en start som flyttes der, blir stående. XP på økter fra før startdatoen telles ikke.
- Økter fra før startdatoen får ingen `xp` og ikke noe «Opptjent»-panel.

### Del 3: Merket på forsiden ([TemplateSessions.vue](../../../src/views/TemplateSessions.vue))

- Høyre i headeren, på linje med «Økter»: en liten ring som fylles mot neste nivå, med nivåtallet i midten, og teksten «Nivå 12». Ingen «XP igjen».
- Trykk åpner Nivå-siden.
- Plassholder (`.skeleton`) til øktene er lest.

### Del 3: Øyeblikket etter økta (ny komponent, i App.vue som `StartCountdown`)

- Vises når «Fullfør økt» lykkes og økta har fått `xp`, over øktsiden økta navigerer til. Det er bokstøtten til nedtellingen: samme svarte flate (90 %), samme ring (13.5rem), men grønn.
- Ringen fylles fra der nivået var før økta til der det er etter. Ved nytt nivå fylles ringen helt, tallet ruller over (12 → 13), og ringen fortsetter fra null.
- Under ringen står «+1 300 XP», så en linje:
  - «520 XP til nivå 13» i en vanlig økt;
  - «Ukesmålet nådd · …» når økta nådde ukesmålet;
  - *(mitt valg)* «5 av 5 økter · 7 uker på rad» når økta nådde ukas antall.

  Til slutt kommer brikker med hva XP-en kom fra: økt, minutter, sett, hver rekord og hvert delmål.
- **Ny prestasjon:** et kort under ringen med emoji, «Ny prestasjon», tittel, beskrivelse og «+750». Flere prestasjoner vises etter tur.
- «Fortsett» er en tekstknapp nederst, som i nedtellingen. Etterpå tones øyeblikket ut over øktsiden.
- Vibrasjon ved start, ved nytt nivå og ved prestasjon (`useHaptics`). Under `prefers-reduced-motion: reduce` tones alt bare inn og ut.
- Får økta `xp` først senere (biblioteket ikke lastet), vises ikke øyeblikket. «Opptjent»-panelet viser XP-en når den er lagret.
### Del 3: «Opptjent»-panelet på øktsiden ([SessionDetails.vue](../../../src/views/SessionDetails.vue))

- Et panel øverst, i sidens vanlige stil, lukket som standard: «Opptjent» med «+1 300 XP» og en pil til høyre, en søyle som viser nivået før (dempet grønn) og det økta la til (grønn), og «Nivå 12 · 2 080 / 2 600 XP» med «520 XP til nivå 13» til høyre.
- Åpnet: én rad per post med navn, detalj og XP. PR har PR-pillen, og delmål har den grønne «Mål nådd»-pillen.
- Vises for alle økter med `xp`. Søylen viser nivået slik det var rundt den økta.

### Del 3: Nivå-siden (ny, `/level`)

- Header etter DESIGN.md: tilbake til forsiden, tittelen «Nivå», metalinje «18 340 XP totalt».
- **Første panel:** ringen med nivåtallet, «Nivå 12», nivånavnet, «2 080 / 2 600 XP · 520 til nivå 13». Så nøkkeltallene «Denne uka» og «Snitt per uke», og «XP per uke» de siste 12 ukene som grønne søyler (følg [CardioWeeklyChart.vue](../../../src/components/CardioWeeklyChart.vue)), med beste uke under.
- **Prestasjoner:** flyttet fra Statistikk. Oppnådde først, med dato og XP. De andre i gråtoner med XP-en de ville gitt. «Vis alle (N)».
- **«Slik får du XP»:** tabellen over, i kortform.

### Del 2 og 3: Prestasjonene

Reglene flyttes ut av [Stats.vue](../../../src/views/Stats.vue) til en egen fil, og Statistikk mister panelet.

- **En prestasjon er oppnådd når den er lagret** på en økt. Den mistes aldri, unntatt når økta den ligger på slettes.
- **Når en økt fullføres**, vurderes alle prestasjoner som ikke er lagret, mot øktene fra startuka. De som nå er oppfylt, lagres på økta.
- **Øktene fra startuka**, ikke hele historikken eller årsfilteret. Andelsmerkene (rep-områdene og «Balansert trening») krever minst 500 reps i grunnlaget, så de ikke kan tas på første økt.
- **Hver prestasjon gir XP etter hvor lang tid den tar** i Eivinds tempo (3–4 økter i uka), eller for kondisjon tre løpeturer à 5 km i uka:
  - 500 (lett): under en måned;
  - 1 000 (middels): 1–4 måneder;
  - 2 500 (vanskelig): 4–12 måneder;
  - 5 000 (episk): 1–2½ år;
  - 10 000 (legendarisk): lenger enn det.

  Enkeltprestasjoner (en lang tur, et raskt tempo) settes etter hvor krevende de er: 5 km middels, 10 km vanskelig, halvmaraton episk, maraton legendarisk. Unntak: 1 000 000 kg er episk etter Eivinds ønske, og 500 km og 50 timer kondisjon er episke ved siden av, siden de tar like lang tid. Streakene står der de var, fordi én bom-uke nullstiller dem.

*(Mine valg)* Endringer i lista:
- «Hurtigøkt» (under 30 minutter) fjernes, fordi den belønner korte økter mens tida gir XP.
- «Powerlifter» sier «alle 4 hovedøvelser», men teller fire vilkårlige øvelser. Beskrivelsen rettes til «1RM på 4 øvelser».
- Streakprestasjonene følger den nye streaken (økter per uke).
- Nye merker:
  - Ukesmål totalt, ikke på rad: første ukesmål, 10, 25 og 52 nådde uker.
  - Rekorder: første rekord, 10, 50 og 100. Gjelder både styrke og kondisjon.
  - Trent tid totalt: 10, 50, 100 og 250 timer. Rettferdig for begge brukerne.
  - Flere økter og sett: 250 og 500 økter, 5 000 og 10 000 sett.

### DESIGN.md og annen dokumentasjon

- Ny farge-rolle: XP og nivå bruker den grønne for «fullført og mål nådd» (`#22c55e` / `#4ade80`).
- «Streak på forsiden» skrives om til streak per økt, med ny tekst i arket og linja uten antall økter.
- Nye mønstre: merket i headeren, øyeblikket etter økta, «Opptjent»-panelet og Nivå-siden.
- «Prestasjoner» flyttes fra Statistikk til Nivå-siden.
- CLAUDE.md:
  - streaken (økter per uke, låste ukesmål) skrives om;
  - et kort avsnitt om nivåer og `xp`-kolonnen legges til;
  - `17_` nevnes under databaseendringer.
- WISHLIST.md får «Toppliste» under ønsket.

## Tilnærming

- **Valgt: XP lagres i en JSONB-kolonne på økta.** Den regnes på telefonen når økta fullføres, og sendes med økta gjennom køen og cachen som finnes.
  - RLS, offline-kø, IndexedDB og sletting virker allerede for raden, så det trengs ingen ny tabell eller ny køtype.
  - Sletting tar XP-en med seg uten egen kode.
  - En toppliste kan senere lese summen per bruker.
- **Valgt bort: en egen tabell `xp_events`.** Den er ryddigere for en toppliste, men krever egen RLS, en ny type i offline-køen og et nytt lager i IndexedDB med egen henting. Det er mer kode og flere ting som kan gå galt uten nett.
- **Valgt bort: XP regnet fra historikken** (første versjon av denne designen). XP ville flyttet seg når målene, øktene eller tallene endres, og det bryter med «opptjent er opptjent».
- **Streaken regnes fortsatt fra historikken.** Med låste ukesmål kan en nådd uke ikke bli unådd, så den trenger ikke lagres.

## Mål, ikke-mål og anti-mål

- **Mål:**
  - Streak per økt, regnet om fra hele historikken.
  - Ukesmål som låses etter ukas første økt.
  - Lagret XP for økt, tid, sett eller kondisjonsminutter, rekorder, ukesmål og prestasjoner, med ukesmålet som største kilde.
  - Nivå 1 fra startdatoen, med alle prestasjoner fra null.
  - Merket på forsiden, øyeblikket etter økta, «Opptjent»-panelet og Nivå-siden, som i skissene.
- **Ikke-mål:**
  - toppliste eller sammenligning mellom brukerne;
  - å rette øvelses-id-er i gamle økter som ikke finnes i biblioteket (1 684 av Eivinds sett);
  - lagring av biblioteket offline (eget punkt i WISHLIST.md);
  - XP-visning i Historikk-lista;
  - pauseuker (eget punkt i WISHLIST.md).
- **Anti-mål:**
  - Daglige streaks eller XP for «dager på rad». Hviledager er planlagt.
  - XP som trekkes fra for en uke uten trening.
  - Lagret XP som endres av målendringer, redigering eller nye XP-tall.
  - En målendring som gjør en nådd uke unådd.
  - Kilo som grunnlag for XP-tabellen, eller regler som gjør at styrke og kondisjon ikke kan sammenlignes. Prestasjonene for totalvolum i kilo («Volumkonge», «1 000 000 kg») beholdes med XP, fordi kondisjon har sine for totale km.
  - Tall som er ulike mellom merket, øyeblikket, panelet og Nivå-siden.
  - Nye fargetoner, eller emoji utenfor prestasjonene.

## Begrensninger

- Følg DESIGN.md og `my-vue-style`. UI-tekst på bokmål, kommentarer på engelsk.
- `useSetMetrics` er eneste kilde for hva et sett er og teller. `isSetCounted`, `setProgressKg`, `setDuration` og `setDistance` brukes, ikke egne regler.
- Øvelser slås opp i `exerciseIndex`. Ukjente id-er gir sett-XP, men ingen muskelgruppe.
- Hver endring i økta oppdaterer IndexedDB-snapshotet (se `fixed-bugs/CACHING_FIX_README.md`). Det gjelder også når `xp` fylles ut i etterkant.
- Databaseendringen er én ny SQL-fil, `17_`, som Eivind kjører i Supabase SQL-editoren. Ingen destruktive endringer.
- Trykkflater minst 44 px. `prefers-reduced-motion` respekteres i øyeblikket og ringene.
- Ingen testrunner: `npm run type-check` og `npm run build` skal være rene. Reglene er rene funksjoner og kan sjekkes med et lite skript.
- Ingen commit, ingen deploy. Eivind tester og deployer selv.

## Mine valg (kan endres i gjennomgang)

- Sletting av en økt fjerner XP-en og prestasjonene som lå på den.
- En gjenopptatt økt får sin egen XP regnet på nytt når den fullføres igjen.
- Uten «økter per uke» finnes ingen streak, og panelet ber om antallet. Kondisjonsplanen får 3 økter per uke som standard i stedet for 0.
- Første gang mål settes, gjelder de med en gang.
- Startdatoen er mandagen i uka nivåene først åpnes. Datoen i Supabase gjelder hvis to enheter er uenige.
- Linja «5 av 5 økter · 7 uker på rad» i øyeblikket.
- Kondisjonsminutter har samme tak som økta, 180 minutter.
- Rekord for kondisjon: lengste distanse eller tid per aktivitet, eller raskeste runde på minst 400 m.
- «Økter per uke» fra 0 til et tall gjelder med en gang.
- Kilo-prestasjonene gir XP, som km-prestasjonene.
- En økt uten telte sett gir ingen XP og teller ikke mot prestasjonene eller streaken.
- Navnene på nivåområdene.
- Endringene i prestasjonslista, og hvilke merker som får hvilken XP-verdi.
- Andelsmerkene krever minst 500 reps i grunnlaget.

## Overlatt til den som bygger

- Formen på JSON-en i `xp`, så lenge den har en versjon og holder postene og prestasjonene.
- Navn på filer og komponenter.
- Nøyaktig animasjon og tid i øyeblikket, innenfor nedtellingens stil.
- Hvilken vanskelighet (og dermed XP-verdi) hvert eksisterende merke får.
- Plassholdere mens data lastes, etter DESIGN.md.
- Hvordan målhistorikken lagrer et mål som gjelder fra neste uke.
