# DESIGN.md

Designstilen for LIFT. Nye sider, og sider som tegnes om, følger dette. Fasiten er **Ukesmål** ([WeekDetails.vue](src/views/WeekDetails.vue)), **Øktdetaljer** ([SessionDetails.vue](src/views/SessionDetails.vue)), **Historikk** ([History.vue](src/views/History.vue)), **Øvelsesdetaljer** ([ExerciseDetail.vue](src/views/ExerciseDetail.vue)), **Statistikk** ([Stats.vue](src/views/Stats.vue)) og **Profil** ([Profile.vue](src/views/Profile.vue)). Står noe her i strid med de sidene, er det dokumentet som skal rettes.

Bare innloggingssidene bruker fortsatt den gamle `.card`-stilen. Se [Kjente avvik](#kjente-avvik) nederst.

## Prinsipper

- **Paneler, ikke kort i kort.** Et panel samler ett tema, for eksempel «Strength» eller «Cardio». Innholdet i panelet deles med tynne skillelinjer, ikke med nye bokser.
- **Typografi før bokser.** Hierarkiet skal komme fra størrelse, vekt og farge på teksten. Trenger du en ramme for å skille to ting, er det ofte for mange ting.
- **Venstrejustert.** Tall og tekst står venstrejustert. Midtstilte flis-rutenett med ikon over tall gir dashbordpreg og brukes ikke.
- **Farge bare når den betyr noe.** Oransje betyr styrke eller hovedhandling, cyan betyr kondisjon, og muskelgruppene har hver sin farge. Alt annet er gråtoner.
- **Styrke og kondisjon står hver for seg.** Kilo og kilometer blandes aldri i samme panel eller diagram.
- **Telefonen først.** Alt designes for 390 px bredde og tommel. Desktop er en bredere versjon av det samme.

## Farger

Fargene er hex-verdier i scoped CSS, bortsett fra flatene: siden er `dark-900` i `tailwind.config.js`, og panelene bruker variablene i `:root` i [style.css](src/style.css). Bruk verdiene under, og ikke finn på nye nyanser.

### Flater

Panelene er frostet glass. Siden er nesten svart med en svak glød bak, og panelet er mørkt, delvis gjennomsiktig glass som gjør det bak uskarpt. Det har en lys linje langs toppkanten og en myk skygge under. Kanten alene skal aldri være det eneste som viser hvor panelet slutter.

- **Gløden** er `body::before` i [style.css](src/style.css): tre svake, mørke radialtoninger (blå øverst til venstre, blågrønn til høyre, varm nederst), `position: fixed`, så den står stille når siden ruller. `body` har `isolation: isolate`, ellers dekker bakgrunnen fra `index.html` gløden. Ingen beholder over `body` kan ha egen bakgrunn (derfor har omslaget i `App.vue` ingen), ellers forsvinner gløden. Gløden skal være svak: den er der for at glasset skal synes, ikke for å gi siden farge. Gradientene står i `--lift-page-glow`.
- **Faste felt som skjuler innhold** bruker `.page-glow-bar` i stedet for en egen bakgrunn: gløden i skjermens størrelse, flyttet opp med `--glow-top` (feltets avstand fra toppen), så feltet møter gløden på siden uten skjøt. Det gjelder stripa under statuslinja på iPhone (`App.vue`) og den faste toppen i aktiv økt (`--glow-top: var(--top-bar)`). Med sidefargen alene, eller `bg-dark-900/80`, ble de mørke bånd, og feltet rundt Dynamic Island ble svart.
- **Uskarpheten** står i hvert panels egen regel, rett under skyggen: `backdrop-filter: blur(20px) saturate(150%)` og det samme med `-webkit-`. Verdiene skrives rett inn, ikke som variabel, fordi eldre Safari ikke tar `var()` i `-webkit-backdrop-filter`.
- **Glass i glass:** legg aldri et glasspanel inni et annet. Det blir mørkere for hvert lag. Ting inne i et panel bruker innfelt flate eller skillelinje.
- **Ark og modaler utenfor panelene:** `backdrop-filter` gjør panelet til ramme for `position: fixed`, så et ark eller en modal inne i et panel blir fanget i panelet. Legg dem utenfor panelene, som i dag, eller bruk `<Teleport to="body">`.
- **Bunnmenyen** (mobil, `App.vue`) er også glass: `bg-dark-900/65 backdrop-blur-xl backdrop-saturate-150`, toppkant `border-white/[0.08]`.
- **Sveip for å slette** og glass: den røde bakgrunnen er bare så bred som åpningen raden etterlater når den glir til venstre (`gapWidth` i [useSwipeToDelete.ts](src/composables/useSwipeToDelete.ts)), og ligger aldri under raden. Da kan radene være gjennomsiktige. Nye sveiperader bruker `gapWidth`, aldri en tett rad over en rød flate.

| Rolle | Verdi | Brukes til |
|---|---|---|
| Side | `#080c16` (`dark-900`) | `body`, og alt som er sidebakgrunn (innlogging, feilside, splash i `index.html`) |
| Panel | `var(--lift-panel)` `#111a2a8c` (55 % dekning), kant `var(--lift-panel-edge)` `#ffffff14`, og `backdrop-filter` som over | Paneler, malfliser, nøkkeltallsfliser, nivåmerket, panelet for aktiv økt og øvelsesradene i aktiv økt, alt som står rett på siden |
| Panelskygge | `var(--lift-panel-shadow)`: `inset 0 1px 0 #ffffff1f, 0 8px 24px #00000070` | Alle panelflater over. Ikke på ting inne i et panel. |
| Trykket rad | `var(--lift-panel-pressed)` `#ffffff0a` (et lyst skjær oppå glasset) | Trykket og hover på rader som åpner en annen side |
| Skillelinje | `#1f2937`, 1 px | Mellom rader og seksjoner i et panel |
| Innfelt | `#0d1117` | Spor bak søyler, sett-brikker, notater |
| Overlegg (ark, dialoger, slide-overs) | `.overlay-glass`: panelglasset. Kant `var(--lift-overlay-edge)` `#ffffff1f`, skillelinje `var(--lift-overlay-divider)` `#ffffff12` | Alt som legger seg over siden, se [Ark, dialoger og slide-overs](#ark-dialoger-og-slide-overs) |
| Bokser og knapper i overlegg | innfelt `var(--lift-overlay-inset)` `#0b1220b3`, kant `#ffffff0f`; knapp `var(--lift-overlay-control)` `#ffffff0d`, kant `#ffffff1a` | Historikkort i et overlegg, ikonknapper og sekundærknapper i arkene |
| Felt (aktiv økt og ark) | felt `#243044`, feltkant `#3d5068`, i fokus `#2d3a4f` med oransje kant | Inndatafelt i arkene. De er tette, også på glasset. |

### Ark, dialoger og slide-overs

Alt som legger seg over siden, har samme glass som panelene: bunnarkene (malarket, streakarket, arket for lang økt og arket i aktiv økt), filterdialogen og andre dialoger, alle slide-overs ([SlideOver.vue](src/components/SlideOver.vue)), oppdateringsvarselet og fargevelgeren i malskjemaet.

- **Flaten** er klassen `.overlay-glass` i [style.css](src/style.css). Uskarpheten står bare der, så en endring av glasset i alle overlegg er én endring. Kant og skygge settes der overlegget er, siden de avhenger av siden det kommer fra: ark får lys toppkant og skygge oppover (`inset 0 1px 0 #ffffff1f, 0 -8px 32px #00000080`), slide-overs lys venstrekant og skygge mot venstre, dialoger lys toppkant og skygge under.
- **Bakteppet** bak et ark eller en dialog er fortsatt mørkt (`rgba(0, 0, 0, 0.6–0.65)`), så glasset viser en dempet side.
- **Inni et overlegg** er det aldri nytt glass: skillelinjer i `var(--lift-overlay-divider)`, bokser i den innfelte fargen, ikonknapper og sekundærknapper i overleggets knappefarge, håndtaket i `#ffffff33`. Feltene beholder feltfargene. Bånd over og under en liste (kolonnetitlene og bunnlinja i arket i aktiv økt) er `#00000026`.
- **Ingen egen bakgrunn i headeren** på en slide-over. Den står over glasset som resten.

### Tekst

| Nivå | Verdi | Brukes til |
|---|---|---|
| Primær | `#fff` / `#f1f5f9` | Titler, nøkkeltall, navn |
| Sekundær | `#e2e8f0` / `#cbd5e1` | Verdier i lister og brikker |
| Dempet | `#94a3b8` | Metalinjer, enheter, seksjonstitler |
| Svak | `#64748b` | Etiketter og hjelpetekst. Aldri informasjon man *må* lese, fordi kontrasten er lav. |

### Aksenter

| Betydning | Verdi | Tonet variant (piller og valgt tilstand) |
|---|---|---|
| Styrke, hovedhandling og valgt | `#f97316` (`primary-500`), trykket `#ea580c` | bakgrunn `#f9731618`, kant `#f9731640`, tekst `#fdba74` |
| Kondisjon | `#06b6d4`, levende og tekst `#22d3ee` | bakgrunn `#06b6d414`, kant `#06b6d440` |
| Fullført, mål nådd og XP | `#22c55e` / `#4ade80`, dempet `#1f6b3a` (nivået før økta i søyler) | bakgrunn `#16a34a1a`, kant `#16a34a50` |
| Sletting og nedgang | `#ef4444` / `#f87171` | trykket `#7f1d1d40` |
| Pause | `#f59e0b` | Bare som tilstand på klokka |

- **Muskelgrupper** har faste farger i [muscleGroups.ts](src/data/muscleGroups.ts). Hent fargene derfra, ikke hardkod dem.
- **Malfarger** er de samme åtte kodene (`templateColors.ts` leser dem fra samme fil). Malfargen brukes på malflisa og i arket for malen, i nedtellingen ved start, i panelet for aktiv økt, som prikk i Historikk og under «Sessions this week» på Ukesmål-siden, og i kalenderen i Statistikk. En mal uten farge, og en økt fra en slettet mal, er grå `#475569` — unntatt i kalenderen, der de blir oransje så en treningsdag aldri ser utrent ut, i startknappen og nedtellingen, som beholder oransje, og i panelet for aktiv økt, der de blir oransje (cyan for bare kondisjon) så panelet aldri ser dødt ut.
- Bryst bruker samme oransje som styrkeaksenten. Det er greit, siden gruppen alltid står med navn ved siden av.
- Grønt og rødt betyr status (fullført og opp, slett og ned). Bruk dem aldri til å vise størrelse, for eksempel anstrengelse.

## Typografi

Fonten er Inter (Google Fonts, se `index.html`) og brukes overalt. Tallene formateres med `Intl` og brukerens format (en-GB eller en-US via `useUnits`): komma i tusener og desimalpunktum («12,400 kg», «77.5»).

| Rolle | Størrelse og vekt | Farge |
|---|---|---|
| Sidetittel | 1.5rem / 700 | `#fff` |
| Metalinje under tittel | 0.8125rem / 400, punktum-skille «·» | `#94a3b8` |
| Seksjonstittel (panel) | 0.75rem / 700, versaler, `letter-spacing: 0.08em` | `#94a3b8` |
| Undertittel i panel | 0.6875rem / 600, versaler, `letter-spacing: 0.05em` | `#64748b` |
| Nøkkeltall | 1.25rem / 700, enhet 0.8125rem / 500 | tall `#fff`, enhet `#94a3b8` |
| Hovedtall for én aktivitet | 2.5rem / 700, `letter-spacing: -0.02em` | `#fff` |
| Radnavn | 0.9375rem / 600 | `#f1f5f9` |
| Metatekst i rad | 0.75rem | `#64748b` |

- Øvelsessiden har sidetittel på 1.25rem, under de andre, fordi øvelsesnavn ofte er lange. Navn som likevel ikke får plass, kuttes med «…».
- `tabular-nums` brukes bare der tall står under hverandre (lister, akser) og på klokker som teller live. Store, enkeltstående tall bruker vanlige siffer.
- Enheten står etter tallet i mindre, dempet tekst: «4,700 <small>kg</small>».
- Tid: én aktivitet skrives som klokke («1:32:12»), og summer som tekst («3 hr 5 min»). Se `formatDuration` og `formatTotalTime`.

## Mønstre

### Panel og seksjonstittel

```css
.panel {
  padding: 1.125rem;
  background: var(--lift-panel);
  border: 1px solid var(--lift-panel-edge);
  border-radius: 1rem;
  box-shadow: var(--lift-panel-shadow);
  backdrop-filter: blur(20px) saturate(150%);
  -webkit-backdrop-filter: blur(20px) saturate(150%);
}

.section-title {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #94a3b8;
}
```

- Panelene har `space-y-5` (1.25rem) mellom seg.
- En seksjonstittel som navngir styrke eller kondisjon, har en prikk på 0.5rem i aksentfargen foran seg.
- Inne i et panel får hver ny del `margin-top: 1rem; padding-top: 1rem; border-top: 1px solid #1f2937`.

### Header

Siden har ingen kort øverst. Først kommer tilbakeknappen, så tittelen, så én metalinje med det viktigste konteksten (dato, varighet). Tilbakeknappen ser lik ut på alle sider og peker til forelderen i brødsmulene. Øvelsessiden er unntaket. Den åpnes fra Øvelser, fra øktdetaljer og midt i en økt, så der går pila dit du kom fra. Ble siden åpnet direkte, går pila til Øvelser. Siden du lander på, starter øverst som ved alle sidebytter.

```html
<router-link
  to="/"
  class="inline-flex items-center justify-center w-10 h-10 flex-shrink-0 bg-[#3F302A] hover:bg-[#4A3A32] rounded-lg transition-colors"
  aria-label="Back to …">
  <svg class="w-5 h-5 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
  </svg>
</router-link>
```

### Nøkkeltall

- Et rutenett med etikett over og tall under, venstrejustert.
- To kolonner på mobil og fire fra 640 px.
- Ingen bakgrunn eller ramme per tall.
- **Sammenligning med forrige uke** (Ukesmål-siden):
  - Inneværende uke viser «last week X» i dempet tekst. En uke som pågår, ville ellers sett ut som en nedgang hver mandag.
  - En ferdig uke viser endringen i prosent, grønn når det gikk bedre og rød når det gikk dårligere.
  - Tempo snur fargene, siden lavere er raskere. En uke uten tempo (kondisjon uten distanse) får ingen sammenligning.
  - Uke uten noe å sammenligne med: ingen linje.

### Rader i lister

- Radene skilles med en tynn linje over (`border-top: 1px solid #1f2937`) og har `padding: 0.875rem 0`.
- Navnet står til venstre og hovedverdien til høyre (`margin-left: auto`). Detaljer går i en metalinje under.

### Navigerbare lister (Historikk)

- Rader som åpner en annen side, går helt ut til panelets kanter (panelet har `overflow: hidden`, raden `padding: 0.875rem 1.125rem`). Da fyller trykket tilstand (`var(--lift-panel-pressed)`) hele raden. Til høyre står en chevron i `#475569`.
- Grupper, for eksempel måneder, får en seksjonstittel **utenfor** panelet, med antall til høyre. Grupper bare når rekkefølgen gir mening (dato), ikke når lista er sortert på noe annet.
- Høyreverdien sier hva økta var: kilo for styrke og tid for kondisjon. En blandet økt viser kilo med «+ cardio» under, så kilo og minutter aldri slås sammen til ett tall.

### Brikker og piller

| Type | Utseende |
|---|---|
| Pille | Radius 999px, tonet aksentfarge. Brukes til PR, anstrengelse og av/på-valg som «+ Distance». |
| Av/på-pille | Av: felt-palett. På: tonet oransje, med × for å slå av. |

### Settliste

- Sett vises som én linje per sett i faste kolonner: nummer, vekt og reps. Bruk `tabular-nums`, med vekten høyrejustert så «80» og «77.5» står på linje ved enheten.
- Listen skal se lik ut med tre sett og med åtte. Ikke bruk brikker som brytes over flere linjer.
- Enhetene («kg», «reps») står i liten, svak tekst.
- Det tyngste settet fremheves i tonet oransje **bare når det er alene om å være tyngst**. Blant like sett er det første ikke spesielt.

### Historikk (øvelsessiden)

- Panelet «History» står sist på øvelsessiden, likt for styrke og kondisjon: øktene der øvelsen er gjort, nyest først. Øvelsessiden har ingen rekordtavle.
- Radene er de samme som på Historikk-siden ([SessionHistoryRow.vue](src/components/SessionHistoryRow.vue), brukt av begge): prikk i malfargen og malnavnet, og under dato, klokkeslett og øktas lengde («Sat 19 Dec, 18:00 · 1 hr»). Raden viser verken sett, tid eller volum for øvelsen. Den er bare en lenke til økta.
- Seks rader vises, og «Show all» nederst viser resten.

### Søyler

- Sporet er innfelt (`#0d1117`). Fyllet har aksent- eller muskelgruppefarge.
- Høyde 0.3125–0.5rem. **Rett i starten, 4 px avrunding i enden.**
- Etikett og verdi står i tekstfarger ved siden av søylen, aldri i søylens farge.

### Plassholdere ved lasting

- Siden tegnes med en gang. Faste tekster (titler, ukedager, knapper) står fra start; bare det som venter på data, er plassholdere.
- En plassholder står **på samme plass og i samme størrelse** som innholdet den holder av: strek for tekst (`.skeleton`), sirkel for prikker (`.skeleton .skeleton--circle`). Når høyden er ukjent, reserveres det største, så innholdet aldri dytter noe nedover.
- `.skeleton` er flate `#1f2937` med en glans i `#334155` som glir over. `.fade-in` toner inn innhold som erstatter en plassholder — bare da, ikke ved hvert besøk.
- Ingen tidsgrense: plassholderen glinser til dataene kommer. Under `prefers-reduced-motion: reduce` står den stille.
- Fasit: forsiden ([TemplateSessions.vue](src/views/TemplateSessions.vue)).

### Malfliser (forsiden)

- **Fliser i rutenett** ([TemplateCard.vue](src/components/TemplateCard.vue)): to kolonner på telefon, også ved 320px, og flere på brede skjermer (`repeat(auto-fill, minmax(8.5rem, 1fr))`). Flisene på samme rad er like høye. Flisa er en panelflate med radius 0.875rem og har ingen startknapp: økta startes fra arket.
- **Malfargen på flisa:** en prikk foran navnet, og en dempet toning som starter i øvre venstre hjørne og ender i et knapt synlig skjær nederst. Fargen skal skille malene, ikke fylle siden med farge. Toningen er `linear-gradient(155deg, color-mix(in srgb, <malfarge> 24%, var(--lift-panel)) 0%, color-mix(in srgb, <malfarge> 3%, var(--lift-panel)) 70%)`. Kanten er `color-mix(in srgb, <malfarge> 20%, #2d3a4f)`, og trykket `color-mix(in srgb, <malfarge> 45%, #3d5068)`. Flisa har panelskyggen og glasset. Plassholderflisene har grå kant `#2d3a4f`. De flate verdiene står i grunnregelen, og `color-mix` legges i en `@supports (color: color-mix(in srgb, red 50%, blue))`-blokk. En flat deklarasjon foran virker ikke som reserve når `color-mix` inneholder `var()`: eldre nettlesere ville da vist flisa gjennomsiktig. En mal uten farge toner i grått.
- **Innhold, ovenfra:**
  - navnet, på én linje;
  - tre tall under hverandre i samme format, stort tall med liten etikett under, så flisene står likt:
    - antall øvelser;
    - sist trent: «today», «yesterday», ukedagen eller datoen;
    - siste økt: kilo når økta hadde styrke, minutter når den bare var kondisjon, aldri kilo og minutter i ett tall. Hadde økta begge deler, står det «last session · + cardio» under kiloene.

    En mal som aldri er kjørt, viser «–» for siste økt og sist trent.

  Flisa viser ikke ukesmålet. Det står i arket.
- **Tallene** kommer fra [templateStats.ts](src/composables/templateStats.ts). Mål-delen i arket regner med samme regel (`sessionGoalRows`) som «Weekly goal» i aktiv økt. Da er arket, Ukesmål-siden og aktiv økt enige.
- **Arket:** et trykk på flisa åpner et bunnark ([TemplateSheet.vue](src/components/TemplateSheet.vue)) i overleggsglasset. Det har:
  - en blyant øverst til høyre (ikonknapp i feltfargene) som åpner malskjemaet;
  - fire nøkkeltall;
  - «This week» med «+N» per gruppe: alt økta legger til, også forbi målet (i motsetning til stolpene i aktiv økt, som stopper ved målet). En gruppe som alt er nådd viser «✓ met», og summen øverst er summen av «+N»-ene;
  - øvelsene gruppert per muskelgruppe med «N sets» fra forrige gang;
  - «Start session» (`btn-primary`) nederst, i malfargen. En mal uten farge beholder oransje.

  Grupperingen er bare visning, og økta følger rekkefølgen i malen.
- **Rekkefølge:** hold inne og dra en flis for å endre den. [useGridReorder.ts](src/composables/useGridReorder.ts) setter flisa inn der fingeren er, og flisene imellom flytter seg ett hakk, som på en hjemskjerm. Flisa løftes med skygge og svak forstørrelse. Rekkefølgen lagres på telefonen per bruker (`templateOrder.ts`), og nye maler havner nederst.

### Nedtelling ved start

- [StartCountdown.vue](src/components/StartCountdown.vue) står i App.vue og ikke på forsiden, så den kan tone ut over øktsiden etter at forsiden er borte. Forsiden ber om den med [useStartCountdown.ts](src/composables/useStartCountdown.ts).
- Den vises i det «Start session» trykkes. Økta opprettes i bakgrunnen mens den teller, så ingenting venter på databasen først.
- En svart flate (90 %) dekker alt, også bunnmenyen. I midten står en ring (13.5rem) som fylles jevnt over de tre sekundene, med tallet inni (6rem / 700). Ring og tall har malfargen, og en mal uten farge er oransje, som startknappen. Sporet er `#1f2937`.
- Under ringen står ordet (2.25rem / 700, `#fff`) og en linje under (1.125rem, `#cbd5e1`): «Focus!», «Almost there!» og «Lift!». Teksten står i en luke med fast høyde, så ingenting flytter seg når den byttes.
- **Bevegelse:**
  - Tallene glir over i hverandre: det nye kommer inn fra litt større, og det gamle krymper bort. Teksten tones ut oppover og inn nedenfra.
  - Det finnes ingen «0». «1» løftes bort (forstørres og tones ut), øktsiden tegnes under, og nedtellingen tones ut over den.
  - Under `prefers-reduced-motion: reduce` tones alt bare inn og ut, uten zoom og glidning.
- «Cancel» er en tekstknapp nederst. Den sletter økta, også når den fortsatt opprettes. Feiler starten, lukkes nedtellingen med en gang og feilmeldingen vises.
- Telefonen vibrerer ved start, ved hvert tall og ved slutten.

### Øyeblikket etter økta

- [SessionXpMoment.vue](src/components/SessionXpMoment.vue) er bokstøtten til nedtellingen og står også i App.vue. «Finish session» ber om det med [useSessionXpMoment.ts](src/composables/useSessionXpMoment.ts) rett før øktsiden åpnes, så det ligger over øktsiden.
- Samme flate som nedtellingen (svart 90 % over alt, også bunnmenyen) og samme ring (13.5rem), men grønn: spor `#1f2937`, nivået før økta i dempet `#1f6b3a` og den nye XP-en i `#22c55e`. Nivåtallet står i midten (6rem / 700, `#4ade80`) med «LEVEL» under.
- **XP-en telles opp fra «+0 XP»** (2.25rem / 700, `#fff`, tall med fast bredde), med logikken i [sessionXpMomentSteps.ts](src/composables/sessionXpMomentSteps.ts). Først telles brikkene, én post utenom prestasjoner hver, i lagret rekkefølge (420 ms telling og 160 ms pause hver, høyst 3,5 sekunder til sammen). En brikke er dempet (`#111827`, tekst `#64748b`) til den telles. Da lyser den opp (`#1f2937`, tekst `#cbd5e1`, «+XP» i `#4ade80`) med et lite løft. Etter en pause kommer prestasjonene én og én (650 ms telling og 700 ms pause hver, høyst 6 sekunder til sammen). Tallet ender alltid på XP-en som er lagret på økta.
- Ringen følger tallet: den fylles mens XP-en telles, og ved nytt nivå ruller nivåtallet opp midt i tellingen og ringen fortsetter fra null.
- Under tallet står én linje (1.125rem, `#cbd5e1`). Mens det telles, viser den «520 XP to level 13», eller «New level!» fra et nytt nivå er nådd. Etterpå står den første som passer: «Weekly goal met · 520 XP to level 13», «5 of 5 sessions · 7-week streak» når økta nådde ukas antall, «New level!», eller «520 XP to level 13».
- **Nye prestasjoner** glir inn fra høyre bakerst i en rad under brikkene, og rada ruller det nye kortet til midten. Plassen til rada, og til prikkene når det kommer to kort eller flere, holdes av fra øyeblikket åpnes, så ringen og tallet står stille når kortene kommer. Rada kan sveipes når tellingen er ferdig. Kortet er tonet grønt (`#16a34a1a`, kant `#16a34a50`) med emoji, «NEW ACHIEVEMENT», tittel, beskrivelse og «+1,000». Rada går helt ut til skjermkantene, og kortet er 75 % av den, så kortet ved siden av stikker fram i kanten. Kortet lyser med grønn kant mens XP-en dets telles. Rada sveipes sidelengs og stopper hvert kort i midten (`scroll-snap`); tomrom i begge ender gjør at også et kort alene, det første og det siste står i midten. Fra to kort står det prikker under. Den aktive er en kort strek i `#4ade80`, de andre er `#334155`, og hver prikk er en knapp som ruller til kortet sitt (for mus og tastatur).
- «Continue» er en tekstknapp nederst. Den toner ut øyeblikket, også midt i tellingen.
- Telefonen vibrerer når øyeblikket vises, ved nytt nivå og ved hver prestasjon. Under `prefers-reduced-motion: reduce` vises sluttilstanden med en gang (alle brikker tent, alle kort i rada), og alt bare tones inn og ut.
- Får økta XP først senere (biblioteket er ikke lastet), eller er den ikke lagret innen 3 sekunder, vises ikke øyeblikket. «Earned» på øktsiden viser XP-en når den er der.
### Streak på forsiden

- **Panelet heter «Weekly goals»** og har streaken (flamme, tall, «week streak», «Record N» når rekorden er høyere), kjeden og dagsporet. Et trykk hvor som helst i panelet åpner Ukesmål-siden. Lenka er et usynlig lag over hele panelet, og knappene i panelet ligger over laget, så de aldri havner inne i en lenke.
- **Streaken teller økter:** en uke er nådd når den har like mange fullførte økter som «sessions per week» i ukas mål. Kjeden fylles med økter mot antallet, og feiringen kommer når antallet nås. Sett, minutter og km gir XP, men påvirker ikke streaken.
- **(i) etter «week streak»** (eller «Start a new streak»): et info-merke på 12 px i `#64748b`, hevet som en fotnote. Trykkflaten er en usynlig sirkel på 44 px. Den vises bare når den ekte streaken står der, ikke på plassholderen.
- **Arket «Week streak»** ([StreakInfoSheet.vue](src/components/StreakInfoSheet.vue)) er et bunnark i overleggsglasset:
  - to nøkkeltall, «Current» og «Record» (rekord 0 vises som «–»);
  - reglene: antall økter du har satt for uka innen søndag, alle økter med noe logget teller (styrke og kondisjon), og færre økter enn målet når uka er over starter streaken på nytt;
  - «Change weekly goals» i feltfargene, som lukker arket og åpner målinnstillingene.
- **Uten ukesmål** slutter panelet med én linje: «No weekly goals yet. Set up ›». «Set up» åpner målinnstillingene direkte.
- **Med mål, men uten antall økter per uke** finnes ingen streak. Panelet slutter da med «Set a number of sessions per week to start a streak. Set up ›», i samme stil.
- **Målinnstillingene etter ukas første økt:** endringer gjelder fra neste mandag. Over lagre-knappen står «You've trained this week, so the changes apply from Monday (week 51).» i 0.75rem, `#94a3b8`. Unntaket er antall økter per uke slått på fra 0, som gjelder med en gang: da står «Sessions per week applies right away.», eller med andre endringer også «The rest applies from Monday (week 51), since you've trained this week.».
- **Ukesmål-siden** viser ikke streaken. Hva som gjenstår denne uka, står i målpanelene der.

### Nivåmerket (forsiden)

- [LevelBadge.vue](src/components/LevelBadge.vue) står til høyre på linja med «Sessions». Det er en pille (radius 999px, panelflate med kant og skygge, 36 px høy) med en liten ring og «Level 12» (0.75rem / 600, `#f1f5f9`). Ingen «XP left».
- **Ringen** ([LevelRing.vue](src/components/LevelRing.vue), 1.6rem) fylles mot neste nivå med `#22c55e` på spor `#1f2937`, fra toppen og med runde ender. Nivåtallet står i midten (0.625rem / 700, `#fff`). Samme komponent i stor utgave (4.6rem, tall 1.75rem / 700 `#4ade80`) står på Nivå-siden.
- Et trykk åpner Nivå-siden. Trykkflaten er 44 px høy (`::before`), selv om pillen er 36 px.
- Til øktene og startdatoen for nivåene er lest, står samme pille med en sirkel og en strek som plassholdere.

### Panel for aktiv økt (forsiden)

- [ActiveSessionButton.vue](src/components/ActiveSessionButton.vue): et eget panel med overskriften «Active session», mellom Ukesmål-panelet og «Templates». Det har full bredde, er et glasspanel som de andre på siden, og har radius 0.875rem. En ring fylles etter fullførte sett. Deretter kommer navn, tid som klokke og «N of M sets», og til slutt en pil. Bare kondisjon: hel ring og «Active time». Et trykk åpner økta.
- **Malfargen i panelet:** ringen, den pulserende prikken og en tynn kant (1.5px, siden 1px så tynn og hakkete ut i hjørnene) har fargen til malen økta ble startet fra. Kanten er `color-mix(in srgb, <farge> 60%, #2d3a4f)`, dempet litt så den ikke blir en skarp ramme, og ringsporet er 25 % i `#243044`. Bakgrunnen er panelglasset, uten toning. Ringen er maskert, så panelet synes midt i. Har malen ingen farge, eller er den slettet, er fargen oransje, eller cyan når økta bare har kondisjon.
- **Sveip til venstre for å avbryte** ([SwipeableCard.vue](src/components/SwipeableCard.vue)). Det spør først, og sletter så økta, som «Discard» inne i økta. Hintet «Swipe left to discard» står til høyre for overskriften, bare på mobil. På PC avbrytes økta med «Discard» i økta.
- Bare på forsiden.

### Knapper

- `btn-primary`: én hovedhandling per visning.
- `btn-secondary`: andre handlinger.
- `btn-sm`: kompakte varianter.
- **Google-søket** (bildesøk som viser hvordan øvelsen gjøres, [googleSearch.ts](src/composables/googleSearch.ts)) er en `btn-secondary` i full bredde rett under headeren på øvelsessiden, med teksten «Search on Google ↗». I hurtigvisningen i aktiv økt står det som en smal «Google ↗» til venstre for «Open exercise page», på samme rad.
- Sletting er en tekstknapp (`#f87171`), ikke en stor rød knapp, med mindre sletting er hele poenget med visningen.

### Kalender (Statistikk)

- Dagene er avrundede ruter (radius 0.5rem) på innfelt bakgrunn.
- En treningsdag er fylt med fargen til malen økta ble startet fra (slik malen er nå). Har malen ingen farge eller er slettet, brukes oransje, så dagen aldri ser utrent ut. Flere økter samme dag fra ulike maler deler ruta i like loddrette striper, første økt til venstre. Ingen forklaring under kalenderen.
- Dagens dato får en hvit ring. Dager utenfor måneden er nesten usynlige.
- Måneden har pilknapper i samme stil som ikonknappene. Over rutenettet står antall treningsdager og hviledager i måneden, fram til i dag. Hviledager vises som et nøytralt tall, ikke som et brudd.

### Opptjent (øktsiden)

- [SessionXpPanel.vue](src/components/SessionXpPanel.vue) er det første panelet på øktsiden, før styrke og kondisjon. Det vises bare for økter med lagret XP, ikke for økter fra før nivåene startet.
- **Lukket som standard:** bare tittel, sum og søyle vises, så panelet tar lite plass over treningen. Hele denne delen er én knapp (inne i overskriften, med `aria-expanded`) som åpner og lukker radene under. En pil (`#64748b`) til høyre for summen snus når radene er åpne.
- Seksjonstittelen «Earned» til venstre, og til høyre «+1,300» (1.25rem / 700, `#4ade80`) med enheten «XP» og pila.
- **Søyla** viser nivået slik det var rundt økta: nivået før i dempet grønt `#1f6b3a`, det økta la til i `#22c55e`, på innfelt spor. Ga økta nytt nivå, starter søyla fra null i det nye nivået. Under står «Level 12 · 2,080 / 2,600 XP» («Level 12» i `#4ade80`) og til høyre «520 XP to level 13» i `#64748b`. På en smal telefon går den høyre delen hel ned på neste linje, aldri delt.
- **Radene** følger «Rader i lister», én per post: navnet, detaljen dempet under og «+XP» til høyre i `#4ade80`. En rekord får PR-pillen, og et delmål og hele ukesmålet får den grønne pillen «Goal met» (bakgrunn `#16a34a1a`, kant `#16a34a50`). Prestasjoner kommer sist, med emoji og «New achievement». Summen øverst er alltid summen av radene.
- Før nivådataene er lest, står en plassholder i panelets form, men bare for en økt som har lagret XP. Eldre økter får aldri panelet eller plassholderen.

### Prestasjoner (Nivå-siden)

- [LevelAchievementList.vue](src/components/LevelAchievementList.vue): kompakte rader med emoji, tittel og beskrivelse, og XP til høyre. Oppnådde merker kommer først, nyeste øverst, med «Earned Nov 3» under beskrivelsen (året bare når det ikke er i år) og «+500» i `#4ade80`.
- Ikke oppnådde merker vises i gråtoner med dempet tittel, så de leses som mål og ikke som trofeer. XP-en de ville gitt, står i `#475569`.
- De første 8 vises, med «Show all (N)» / «Show fewer».
- Prestasjonene står bare på Nivå-siden, ikke på Statistikk. Alle starter på null ved nivåstarten, så de teller økter fra startuka, ikke hele historikken eller årsfilteret.

### Nivå-siden

- [LevelDetails.vue](src/views/LevelDetails.vue) på `/level`, åpnet fra nivåmerket på forsiden. Header som Ukesmål-siden: brødsmuler «Sessions › Level», tilbake til forsiden, tittelen «Level» og metalinja «18,340 XP total».
- **Første panel:** den store ringen ([LevelRing.vue](src/components/LevelRing.vue), 4.6rem) med nivåtallet, og ved siden av «Level 12» (1.25rem / 700), nivånavnet (0.875rem / 600, `#4ade80`), og så to linjer: «2,080 / 2,600 XP» (`#94a3b8`) og «520 XP to level 13» (`#64748b`), alltid hver for seg så teksten aldri brytes midt i. Så nøkkeltallene «This week» og «Avg per week» med enheten «XP», og til slutt «XP per week».
- **XP per uke** ([LevelWeeklyChart.vue](src/components/LevelWeeklyChart.vue)) følger diagramreglene: grønne søyler (`#22c55e`) fra null for de siste 12 ukene, og uka som pågår i `#22c55e80`. Aksen navngir bare første og siste uke («Week 39», «Week 50»). Under står «Best week: 1,030 XP in week 49».
- **Prestasjoner** med «21 of 47» til høyre i grønt, se over.
- **«How you earn XP»:** rader med hva som gir XP til venstre og XP-en til høyre i `#4ade80`, hentet fra `LEVEL_XP_RULES`, så tallene aldri skiller seg fra reglene.
- Til dataene er klare, står plassholdere i innholdets form: ring, streker, et diagramfelt og 8 prestasjonsrader. «How you earn XP» står fra start.

### Skjema (Profil)

- Feltene er stablet i én kolonne på mobil og står i to fra 768 px. Etiketten står over feltet (0.8125rem / 600, `#cbd5e1`). «optional» står dempet etter etiketten, og hjelpeteksten står under (0.75rem, `#64748b`).
- Felt bruker den felles `.input-field`-klassen.
- Handlingen står nederst i panelet etter en skillelinje: full bredde på mobil, høyrejustert fra 640 px. Én `btn-primary` per side. Andre skjema på samme side bruker `btn-secondary`.
- **Units** er et eget panel med egen «Save units», dimmet til noe er endret. Hver innstilling er en rad (3rem) med navnet til venstre og en liten pillevelger til høyre: 1.75rem høy, 0.75rem / 600 tekst i `#64748b`, og valgt verdi hvit på `#334155`. Velgeren slipper den globale 44px-minstehøyden, siden raden rundt er stor nok å treffe. Kroppsvekten har enheten inne i feltet, etter tallet.
- Utlogging er en rad i rød tekst i et eget panel nederst, ikke en stor rød knapp.

### Bunnark (aktiv økt)

- Brukes til redigering underveis i økta. Arket kan være opptil 3/4 av skjermhøyden, det samme som malarket på forsiden, og innholdet holdes kompakt. Blir innholdet høyere, scroller det inne i arket.
- Mens et ark er åpent, står siden bak helt stille ([useBodyScrollLock.ts](src/composables/useBodyScrollLock.ts)). `body` er låst, og sveip som arket ikke selv kan scrolle, blir avbrutt. Det gjelder sveip på bakgrunnen, og sveip i et ark som får plass. På iPhone går slike sveip ellers forbi den låste `body` og flytter siden.
- Hover-stiler gjelder bare med mus (`hoverOnlyWhenSupported` i Tailwind, og `@media (hover: hover)` rundt egne `:hover`-regler). Ellers blir hover hengende på det som lå under fingeren når arket lukkes med et trykk.
- Håndtaket øverst er en tynn strek, men hele toppen av arket er trykkflate for å lukke.
- **Dra ned for å lukke** ([useSheetDrag.ts](src/composables/useSheetDrag.ts)) gjelder dette arket, arket for lang økt, og malarket og streakarket på forsiden:
  - Bare toppen kan gripes: streken og headeren. Den har `touch-action: none`, og resten av arket ruller og virker som før.
  - Arket følger fingeren, og bakgrunnen tones ut.
  - Det lukkes etter en fjerdedel av høyden eller ved et raskt sveip, og spretter ellers tilbake.
- Hold arket kompakt, men skjul ikke felt som brukeren vil fylle ut underveis. Kondisjonsarket viser anstrengelse og notat i alle tilstander.
- Arket har ingen egen knapp for å fullføre. Økta fullføres med «Finish session» på selve øktsiden, så det finnes bare én måte å avslutte på.
- **Sett og runder virker likt:**
  - Nye legges til med den tonede oransje knappen med +-ikon («+ Set» / «+ Round») under lista, med en kort oppsummering til venstre.
  - De slettes ved å sveipe raden til venstre. En rød bakgrunn med søppelkasse fyller åpningen raden etterlater, og radene selv er gjennomsiktige på glasset.
  - Sveiper du bort den siste raden, fjernes hele øvelsen, med bekreftelse.
- **Lang økt ved fullføring** ([LongSessionSheet.vue](src/components/LongSessionSheet.vue)):
  - Når «Finish session» trykkes mer enn 3 timer etter start, kommer et ark i overleggsglasset i stedet for «Finish the session?»-boksen.
  - Arket har tittelen «This session has run for 24 hr 39 min» og under den «Push · started yesterday at 6:06 PM».
  - Så kommer en vennlig linje: «Whoa, that's an unusually long session! Is that right, or did you forget to finish it?»
  - Deretter kommer to felt for timer og minutter, fylt inn med snittet for malen ([longSession.ts](src/composables/longSession.ts)), og under dem «Save 1 hr 5 min» (`btn-primary`).
  - Nederst står tekstknappen «Yes, 24 hr 39 min is right». Advarselen om ufullførte sett står som hjelpetekst.

## Mobil og berøring

- **Referansebredde:** 390 px, med 16 px sidemarg (`px-4` på `main`). Sjekk 320 px også.
- **Trykkflater:** `style.css` gir alle knapper og felt minst 44 px. Bare tette rutenett der hver rute er et eget mål, som anstrengelse 1–10 og ukevelgeren, kan gå under, og da med `min-width: 0` / `min-height: 0` lokalt. Det samme gjør (i) bak streaken på forsiden: den ser ut som 12 px, men en usynlig sirkel på 44 px (`::before`) er trykkflaten.
- **Safe area:** bruk `env(safe-area-inset-bottom)` nederst i ark og faste elementer. Øverst brukes `var(--top-bar)` (style.css) i stedet for `env(safe-area-inset-top)`. Den dekker statuslinja pluss båndet iOS gjør uskarpt under den, og den tette stripen i App.vue er like høy. Alt som skal ligge øverst og være lesbart, starter under `--top-bar`.
- **Bevegelse:** pulserende eller animerte detaljer slås av under `prefers-reduced-motion: reduce`.
- **PWA:** appen skal fungere i alle store mobil- og desktopnettlesere, og som installert app.

## Diagrammer

- **Én måleenhet per akse.** Kilo og minutter vises i hvert sitt diagram eller hver sin rad, aldri med to y-akser.
- **Én serie, én farge.** Cyan for kondisjon, oransje for volum. Da trengs ingen legend, fordi tittelen sier hva det er.
- **Tomme perioder vises** som tomme søyler, så opphold i treningen synes.
- **Rutenett** er heltrukne hårstreker (`#334155`), aldri stiplede.
- **Ingen tall på hver søyle.** Vis heller utvalgte tall, som snitt og beste uke, under diagrammet.
- Søylene følger samme form som over: rett start, 4 px avrunding, maks 24 px brede.
- Bruk [CardioWeeklyChart.vue](src/components/CardioWeeklyChart.vue) som mal.
- **Søyler for mengde, linje for nivå.**
  - Mengder (minutter, kilo per uke) vises som søyler som starter på null.
  - Et nivå over tid (tyngste sett per uke) vises som en 2 px linje med 8 px punkter og en 2 px ring i panelfargen.
  - Uker uten data blir hull i linja, ikke en forbindelse.
  - Under grafen står start- og sluttverdien («From 67.5 kg in week 33 to 80 kg in week 42»).
  - Se tyngste sett i [ExerciseDetail.vue](src/views/ExerciseDetail.vue).
- **Tall i stedet for søyler når verdiene ligger tett**, for eksempel snitt kg per rep fra 69 til 78. Søyler fra null blir da like lange og bare støy. Vis i stedet en rad med etikett og tall, eldst til venstre.

## Ikke gjør

- Ikon i farget firkant over hvert nøkkeltall.
- Gradienter, glød og glass-effekter. Unntaket er malfargetoningen på malflisene på forsiden.
- Emoji i grensesnittet. Unntaket er prestasjonsmerkene, som allerede har dem.
- Kort inne i kort.
- Midtstilte rutenett med tall i aksentfarge som eneste innhold.
- Rødt og grønt for størrelse, eller statusfarger brukt som seriefarger.
- Nye hex-verdier som «nesten» matcher en eksisterende.

## Kjente avvik

Dette bryter med stilen i dag og ryddes når den aktuelle siden tegnes om:

- **Innloggingssidene** (Login, ResetPassword) bruker `.card` (`#1e293b` / `#334155`).
- **`.input-field` i `style.css`** setter `border-dark-600` og nullstiller den rett etter med `border: 1px solid;`. Da blir kantfargen tekstfargen, altså hvit, på alle felt i appen. Det er en enlinjes retting, men den endrer alle skjemaene samtidig.
- **Tilbakeknappens farger** (`#3F302A` / `#4A3A32`) er hardkodet i fem filer. Den bør bli en felles komponent.
- **Seksjonstitlene på Ukesmål-siden og tittelen «Weekly goals» i panelet på forsiden** bruker `#6b7280`, mens resten følger `#94a3b8`, som har bedre kontrast.
- **Nøkkeltallene på Ukesmål-siden** er midtstilte fliser med ramme og tallet over etiketten, ikke rutenettet under [Nøkkeltall](#nøkkeltall). Kondisjon har ingen flis: kondisjonstida står øverst i panelet «Cardio goals», som stort tall i `#22d3ee` (1.5rem / 700) med etiketten «Cardio time» og sammenligningen med forrige uke til høyre. Minuttene i panelets overskrift vises da ikke, siden tallet står rett under.
- **Lasting på Ukesmål-siden** bruker gamle grå blokker (`animate-pulse`), ikke plassholdere i innholdets form. Åpnes siden direkte, står det «0 sets» i Styrkemål til øvelsesbiblioteket er lastet, i stedet for en plassholder.
- **Alle farger er hex i scoped CSS.** De bør på sikt bli CSS-variabler, så dette dokumentet og koden ikke kan komme ut av takt.
