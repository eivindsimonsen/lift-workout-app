# XP-øyeblikket teller opp — design

## Hvorfor

I dag står «+1 130 XP» ferdig fra starten, og prestasjonene vises én og én bak «Fortsett». Eivind vil se XP-en klatre bit for bit, som medaljene i Call of Duty, og bla gjennom alle prestasjonene med et sveip i stedet for å trykke seg gjennom dem.

## Hva

### Tellingen

- Tallet starter på «+0 XP» og telles opp i steg. Først kommer brikkene (alt utenom prestasjoner) i den rekkefølgen de er lagret, så en pause, så prestasjonene én og én. Totalen inkluderer prestasjonene.
- En brikke er dempet til den telles. Da lyser den opp (bakgrunn `#1f2937`, «+XP» i `#4ade80`) med et lite løft.
- Ringen og nivåtallet følger tallet. Ringen fylles mens XP-en telles. Ved nytt nivå ruller nivåtallet midt i tellingen, og ringen fortsetter fra null, med samme rulling som i dag.
- Linja under tallet viser «385 XP til nivå 6» mens det telles, og «Nytt nivå!» fra et nytt nivå er nådd. Når tellingen er ferdig, står linja som i dag: den første som passer av «Ukesmålet nådd · …», «5 av 5 økter · 7 uker på rad», «Nytt nivå!» og «… XP til nivå …».
- Tempo som i skissen: om lag 0,4 s telling per brikke med 0,16 s pause, 0,65 s pause før prestasjonene, så 0,65 s telling og 0,7 s pause per prestasjon. Med mange prestasjoner krymper pausene, så hele forløpet holder seg under om lag 10 sekunder.

### Prestasjonene (variant A fra skissen)

- Hver prestasjon glir inn bakerst i en vannrett rad under brikkene, og XP-en dens legges på totalen.
- Kortet er det tonede grønne kortet fra i dag (emoji, «NY PRESTASJON», tittel, beskrivelse, «+1 000»), men 82 % bredt, så kortet ved siden av stikker fram i kanten. Det nye kortet lyser kort opp med en grønn kant, og rada ruller det til midten.
- Fra to prestasjoner står det prikker under rada. Den aktive er en kort strek. Med én prestasjon står bare kortet.
- Når tellingen er ferdig, kan man sveipe gjennom alle kortene. De stopper i midten, og prikkene følger med.

### «Fortsett» og resten

- «Fortsett» lukker alltid, også midt i tellingen. XP-en er lagret allerede.
- Telefonen vibrerer som i dag: når øyeblikket vises, ved nytt nivå og ved hver prestasjon.
- Under `prefers-reduced-motion: reduce` vises sluttilstanden med en gang: alle brikker tent, alle kort i rada, ingen telling. Alt tones bare inn og ut.
- Er XP-en ikke lagret innen 3 sekunder, vises ikke øyeblikket, som i dag.

## Tilnærming

- **Valgt: vanlig vannrett scrolling med snap-punkter.** Rada er en liste nettleseren scroller selv, med `scroll-snap` som stopper hvert kort i midten. Det gir telefonens egen fart og følelse, uten nytt bibliotek og med lite kode. [useBodyScrollLock.ts](../../../src/composables/useBodyScrollLock.ts) avbryter i dag alle sveip i et panel som får plass, og da kan ikke rada sveipes på iPhone. Den får et unntak: et sveip som starter i et element som kan scrolle sidelengs, slippes gjennom.
- **Valgt bort: egen sveip i JavaScript**, som sveip-for-å-slette på settene. Den trenger ikke endre låsen, men krever mer kode for fart og sprett og blir vanskelig å få like jevn som telefonens egen scrolling.
- **Valgt bort: et karusellbibliotek** (Swiper, Embla). Det er en avhengighet for én rad, og det måtte uansett hatt sin egen håndtering av låsen.
- Tellingen er én liste med steg som driver ett tall. Ringen, nivåtallet og linja regnes fra tallet med `getLevelProgress`. Det erstatter dagens egne ring-animasjon (`buildLaps` og `playRing` i [SessionXpMoment.vue](../../../src/components/SessionXpMoment.vue)).

## Mål, ikke-mål og anti-mål

- **Mål:**
  - det er gøy å se XP-en klatre;
  - alle prestasjonene fra økta kan ses med et sveip.
- **Ikke-mål:**
  - endringer i hvordan XP regnes eller lagres;
  - «Opptjent» på øktsiden;
  - lyd.
- **Anti-mål:**
  - et forløp som drar ut (mer enn om lag 10 sekunder);
  - sveip i rada som flytter siden bak på iPhone;
  - tall i øyeblikket som er uenige med XP-en som er lagret.

## Begrensninger

- Følg `DESIGN.md` og `my-vue-style`. UI-tekst på bokmål, kommentarer på engelsk.
- Unntaket i scroll-låsen skal ikke endre noe for de andre arkene. Ingen av dem har en rad som scroller sidelengs i dag.
- `npm run type-check` og `npm run build` skal være rene.

## Mine beslutninger (kan endres i gjennomgang)

- Tempoet og taket på om lag 10 sekunder.
- Prikkene er knapper som ruller til kortet sitt. Da kan kortene ses med mus på PC også, der et vanlig musehjul ikke scroller sidelengs, og de kan nås med tastatur.
- Nye kort glir inn fra høyre, og rada ruller det nye kortet til midten.
- Ringen har ikke lenger en egen øvre grense på 2,6 sekunder. Den følger tellingen.
- Avsnittet «Øyeblikket etter økta» i `DESIGN.md` skrives om etter dette. Der står også «+750» for et prestasjonskort, som er utdatert.
