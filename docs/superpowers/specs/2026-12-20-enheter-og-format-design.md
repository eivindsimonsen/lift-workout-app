# Enheter og datoformat — design

## Hvorfor

Appen skal ut i App Store på engelsk, og brukere utenfor Norge forventer egne enheter og datoformat. I dag vises alt utenfor aktiv økt i kg og km, med norske tall og datoer («82,5», «20. des.»). Dette er steg 2 av oversettelsen. Steg 1 (muskelgruppe-ID-er) er ute. Steg 3 oversetter tekstene, og **steg 2 og 3 deployes sammen**, så appen aldri viser engelske datoer i et norsk grensesnitt hos brukeren.

## Mål

- Brukeren velger i Profil hvilken vektenhet (kg/lbs), distanseenhet (km/mi) og hvilket datoformat (UK/US) hen foretrekker.
- Alt utenfor aktiv økt vises i den valgte enheten og det valgte formatet: historikk, statistikk, ukemål, rekorder, 1RM, XP-linjer og prestasjoner.
- I aktiv økt velges enheten fortsatt per øvelse: kg · lbs som i dag, og en ny km · mi-bryter for kondisjon. Maskiner på samme senter kan være merket kg eller lbs, og hver bruker løper i den enheten hen vil.

## Ikke mål

- Oversettelse av tekstene. Nye tekster skrives på norsk nå og oversettes i steg 3.
- Kondisjonstyper (løping, svømming, sykkel) og at sykkel teller som løping i prestasjonene. Det kommer med kondisjonsoppgraderingen senere.
- Stone som kroppsvekt, egne enheter for kroppsmål, eller andre regioner enn UK og US.
- Sortering (`localeCompare` med `"no"`) og uka: **uka starter mandag for alle**, også med US-format.

## Anti-mål

- At en bruker taper eller får XP eller prestasjoner fordi hen bytter innstilling. Opptjente prestasjoner og lagret XP endres aldri.
- At lagrede data endres når innstillingen endres. Sett lagres som i dag, og regnestykkene gjøres i kg og meter uansett innstilling.
- At samme omregning skrives på nytt i hver view.

## Begrensninger

- `useSetMetrics.ts` er eneste kilde for hva et sett veier og hvor langt det er (CLAUDE.md). Omregningen og formateringen bor der eller ved siden av.
- Regelfilene (`levelRules.ts`, `levelAchievements.ts`, `goalStreak.ts`, `templateStats.ts`, `templateGroups.ts`) er rene og kjører utenfor Vite. De kan ikke lese Vue-tilstand eller bruke `@/` ved kjøring.
- Appen er offline først. Innstillingen må være kjent når appen starter uten nett.
- Lagret XP regnes aldri om (CLAUDE.md, «Levels and XP»).
- Ingen databaseendring trengs: innstillingen ligger i `user_metadata`, og det nye feltet på settet ligger i JSONB-kolonnen `exercises`.

## Tilnærming

Valgt: **A — formatererne tar enheten som argument.** Hjelperne i `useSetMetrics` (vekt, distanse, tempo) og nye hjelpere for tall og datoer får enhetene som parameter. Regelfilene får enhetene sendt inn, slik de i dag får målene. Komponentene bruker en liten `useUnits()` som leser innstillingen og gir dem ferdig bundne versjoner. Hvert kallsted endres én gang, og `npm run type-check` finner dem.

Forkastet:

- **B — formatererne leser en global innstilling.** Færrest endringer, men regelfilene ville avhenge av app-tilstand, og logikksjekkene kunne ikke teste både kg og lbs.
- **C — hver view regner om selv.** Samme omregning i et tjuetall filer er der kg/lbs-feil oppstår.

## Hva som er bestemt

### Innstillingene i Profil

Valgt utforming: **B** i skissene, i panelet «Personlig informasjon».

- **Vekt:** en kg/lbs-bryter sitter på feltet «Kroppsvekt». Den bestemmer foretrukket vektenhet i hele appen, ikke bare kroppsvekten.
- **Distanse** (km/mi) og **Datoformat** (UK «20 Dec» / US «Dec 20») står rett under, som to rader med samme type bryter.
- Alt lagres med knappen «Lagre endringer», sammen med navn, telefon og kroppsvekt.
- Bytter brukeren kg/lbs, regnes tallet i kroppsvektfeltet om (82,5 kg → 181,9 lbs). Kroppsvekten lagres fortsatt i kg i `user_metadata.bodyweight`. Gyldig område er 30–300 kg, vist i valgt enhet.
- Innstillingen lagres i `user_metadata`, slik at den følger brukeren mellom enheter.
- En bruker uten lagret innstilling får en standard som lagres i `user_metadata` første gang appen kjører, slik at alle enhetene hens er enige og scorer likt. En bruker som allerede har økter, får kg, km og UK, som er det appen har vist til nå. Det gjelder Eivind. En ny bruker får lbs, mi og US når telefonen er satt til US (`navigator.language` med region US), ellers kg, km og UK.

### Aktiv økt

- **Styrke:** kg · lbs-bryteren er som i dag, per øvelse. En øvelse som aldri er logget, starter i foretrukket vektenhet (i dag alltid kg). En øvelse som er logget før, starter i enheten fra forrige gang, som i dag.
- **Kondisjon:** en understreket km · mi-bryter over rundene, lik kg · lbs-bryteren (skisse **A**). Den vises når distanse er slått på. Den gjelder alle rundene i øvelsen, starter i foretrukket distanseenhet for en ny øvelse og i forrige gangs enhet ellers.
- Bytter brukeren km/mi etter å ha skrevet inn en distanse, beholdes tallet hen skrev og leses i den nye enheten (5,02 km blir 5,02 mi). Det er slik kg · lbs virker i dag: man skriver tallet og retter enheten etterpå.
- Arket viser tallene i enheten de ble skrevet i, også tempo (/km eller /mi) og «Sist 8×60kg»-hintet. Rekorder og historikk som vises inne i arket, følger foretrukket enhet.
- Volumkolonnen og summene i arket vises i foretrukket vektenhet (i dag alltid kg).
- Linja om kroppsvekt under kg · lbs («Kroppsvekt 82,5 kg · fra profilen») vises i øvelsens enhet.

### Visning ellers

Alt som i dag viser kg, km, /km eller norske tall og datoer, bruker innstillingen. Det gjelder blant annet:

- Historikk, øktdetaljer, øvelsesdetaljer (rekorder, 1RM, grafer), statistikk, ukemål (`/week` og forsiden), malkort og malark.
- Ukemålet for distanse. Det lagres fortsatt i km (`cardio.kilometresPerWeek`), men vises og justeres i foretrukket enhet. Med mi går stepperen i hele miles. `normalizeGoals` runder i dag km til hele tall og må beholde desimalene.
- XP-linjer: rekorder i vekt, distanse og tempo vises i foretrukket enhet (beløpene er lagret i kg, meter og sekunder per km). Øyeblikket etter «Fullfør økt» bruker samme tekster.
- Et sett som ble skrevet i foretrukket enhet, vises med tallet som ble skrevet (135 lbs blir aldri 134,9). Et sett i den andre enheten regnes om (60 kg vises som 132,3 lbs).

### Omregning

- Alle summer og sammenligninger gjøres i kg og meter som i dag (`setLoadKg`, `setProgressKg`, `setDistance`). Omregningen til lbs eller mi skjer én gang, rett før tallet vises.
- Distanse lagres fortsatt i meter (`set.distance`). Settet får i tillegg `distanceUnit?: "km" | "mi"`, enheten det ble skrevet i. Mangler den, er det km, som gjelder alle runder fra før dette steget.
- Konstantene er 1 lbs = 0,45359237 kg (finnes som `LBS_TO_KG`) og 1 mi = 1 609,344 m.
- En distanse under 1 mi vises i mi med to desimaler (0.50 mi), ikke i yards. Under 1 km vises som i dag i meter.
- Distanser lagres i hele meter. Imperiale terskler for mål og prestasjoner rundes derfor ned til hele meter og hele kg før sammenligningen, så en runde på nøyaktig 10 mi når et mål på 10 mi.

### Tall og datoer

- UK formaterer med `en-GB`, US med `en-US`. Begge gir desimalpunktum og komma i tusener («12,400 kg», «82.5»). US gir 12-timersklokke der klokkeslett vises (Historikk og øktdetaljer). Uka starter mandag uansett.
- Inndatafelt godtar fortsatt både komma og punktum.
- Alle de rundt 40 stedene som i dag bruker `"no-NO"` til tall eller datoer, går gjennom de nye hjelperne.

### Prestasjoner

- **Én prestasjon, to terskler.** En prestasjon med enhet har en terskel i kg eller km og en rund terskel i lbs eller mi, med samme ID og samme XP. Den kan fortsatt bare tjenes én gang. Terskelen som gjelder, er den foretrukne enheten når økta scores.
- Opptjente prestasjoner endres aldri av innstillingen. De lagres som i dag som XP-linjer på økta de ble tjent på, og lista leser dem derfra. Tittel og beskrivelse vises i brukerens enhet nå.
- Sletter brukeren økta en prestasjon ble tjent på, forsvinner den med XP-en, som i dag. Neste økt tjener den igjen hvis terskelen i dagens enhet fortsatt er nådd.
- Kjent hull, godtatt: `markSessionAsActive` nuller XP-en når en fullført økt gjenopptas, og da scores prestasjonene på nytt i dagens enhet. Ingen knapp kaller den i dag (fjernet i 459199e), så det skjer ikke. Kommer gjenopptak tilbake, må prestasjonslinjene på økta beholdes.
- Bytte av enhet kan flytte terskelen for prestasjoner som ikke er tjent ennå, så en kan komme en økt tidligere eller senere. Total XP over tid blir den samme.
- Løpsdistansene beholdes som de er for alle: 5 km og 10 km i strekk, halvmaraton og maraton.

| Prestasjon | Metrisk (i dag) | Imperialt |
|---|---|---|
| `volume-100k` | 100 000 kg | 250 000 lbs |
| `volume-250k` | 250 000 kg | 500 000 lbs |
| `volume-500k` | 500 000 kg | 1 000 000 lbs |
| `volume-1m` | 1 000 000 kg | 2 500 000 lbs |
| `volume-2500k` | 2 500 000 kg | 5 000 000 lbs |
| `volume-5m` | 5 000 000 kg | 10 000 000 lbs |
| `cardio-km-10` | 10 km totalt | 5 mi totalt |
| `cardio-km-100` | 100 km totalt | 50 mi totalt |
| `cardio-km-500` | 500 km totalt | 250 mi totalt |
| `cardio-pace-6` | under 6:00 /km | under 10:00 /mi |
| `cardio-pace-5` | under 5:00 /km | under 8:00 /mi |
| `cardio-pace-4` | under 4:00 /km | under 6:30 /mi |

Tempoprestasjonene krever fortsatt en runde på minst 1 000 m, også med mi.

### Lagring

- Innstillingen ligger i `user_metadata.units` som `{ weight: "kg" | "lbs", distance: "km" | "mi", dateFormat: "uk" | "us" }`.
- Den speiles i `localStorage` per bruker, slik `useTrainingGoals` speiler målene, så den er kjent når appen starter uten nett, og så en lagring på denne enheten gjelder med en gang selv om `user_metadata` i økta er inntil en time gammel. Ved oppstart vinner kopien i `user_metadata` over speilet, som for målene.
- Innstillingen lagres med «Lagre endringer» og krever nett, som resten av Profil i dag.
- `distanceUnit` må med overalt der et sett bygges eller kopieres felt for felt, for eksempel i `updateWorkoutSessionOffline` (`useSupabaseData.ts`), slik `weightUnit` er i dag.

### Utrulling

- Ingen SQL. Gamle sett uten `distanceUnit` er km.
- Steg 2 deployes sammen med steg 3. Eivind deployer.

## Valg Claude tok

- Standardvalget lagres første gang appen kjører. Brukere som allerede har økter får kg, km og UK; nye brukere følger telefonens region (US → lbs, mi, US; ellers kg, km, UK).
- Kopien i `user_metadata` vinner ved oppstart, som for målene, og lagring krever nett som resten av Profil.
- Under 1 mi vises i mi med to desimaler, og imperiale terskler rundes ned til hele meter og kg.
- Navnene `units`, `weight`, `distance`, `dateFormat` i `user_metadata`, og speilingen i `localStorage`.
- Distanse lagres i meter med `distanceUnit` ved siden av, ikke som skrevet tall, så all statistikk virker uendret.
- Bytte km/mi etter innskriving leser tallet i ny enhet, som kg · lbs.
- Kroppsvektlinja i arket vises i øvelsens enhet. Volum og summer i arket vises i foretrukket enhet.
- De imperiale tersklene i tabellen over, og at tempoprestasjonene fortsatt krever minst 1 000 m.
- Ukemålet for distanse går i hele miles med mi, og lagres som km uten avrunding.

## Overlatt til den som bygger

- Filnavn og funksjonsnavn for de nye hjelperne og `useUnits()`, innenfor tilnærming A.
- Hvordan stepperen for distansemålet runder når et mål lagret som km vises i mi (og omvendt).
- Hvordan prestasjonsdefinisjonene uttrykker to terskler og to titler.
- Rekkefølgen filene endres i.

## Dokumentasjon som oppdateres

- `CLAUDE.md`, «Weight units»: visningen utenfor arket følger foretrukket enhet, ikke alltid kg; `distanceUnit` på kondisjonssett; innstillingen i `user_metadata.units`.
- `DESIGN.md`, «Typografi»: tallene formateres med valgt format, ikke `no-NO`.
