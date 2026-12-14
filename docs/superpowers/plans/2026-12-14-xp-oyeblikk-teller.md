# XP-øyeblikket teller opp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** XP-tallet i øyeblikket etter økta telles opp fra 0 (brikkene først, så prestasjonene én og én), og prestasjonene ligger i en sveipbar rad. «Fortsett» lukker.

**Architecture:**
- En ny ren fil, `sessionXpMomentSteps.ts`, gjør XP-postene om til en liste med steg (brikker, så prestasjoner) og regner ut tempoet. Den har bare typeimporter, så den kan sjekkes med Node uten testrammeverk.
- `SessionXpMoment.vue` går gjennom stegene og teller ett tall (`countedXp`). Ringen, nivåtallet og linja regnes fra `getLevelProgress(before.totalXp + countedXp)`. Rada er vanlig vannrett scrolling med `scroll-snap`.
- `useBodyScrollLock.ts` slipper gjennom sidelengs sveip som starter i et element som kan scrolle sidelengs.

**Tech Stack:** Vue 3 (`<script setup>`), TypeScript, scoped CSS. Sjekk med `node --experimental-strip-types` (Node 22) og Playwright i scratchpad.

**Spec:** `docs/superpowers/specs/2026-12-14-xp-oyeblikk-teller-design.md`

## Global Constraints

- **Git og stil:** ikke commit, stage, branch eller push. Eivind går gjennom og committer selv. `my-vue-style` (ett steg per linje, `if` med krøllparenteser, script → template → style). Kommentarer på engelsk, UI-tekst på bokmål. Ikke omformater hele filer.
- **Tempo:** brikke 420 ms telling + 160 ms pause, høyst 3 500 ms for alle brikkene. Pause før prestasjonene 650 ms. Prestasjon 650 ms telling + 700 ms pause, høyst 6 000 ms for alle prestasjonene. Pause før første brikke 450 ms.
- **Kort:** 82 % bredt, tonet grønt som i dag (`#16a34a1a`, kant `#16a34a50`). Det nyeste kortet lyser mens det telles (kant/glød i `#22c55e`). Prikker fra to kort, aktiv prikk er en kort strek i `#4ade80`, de andre `#334155`.
- **Brikke:** dempet til den telles (tekst `#64748b`, bakgrunn `#111827`, «+XP» `#475569`), tent etterpå (tekst `#cbd5e1`, bakgrunn `#1f2937`, «+XP» `#4ade80`) med et kort løft (`scale(1.06)`).
- **Sluttall:** når stegene er ferdige, settes `countedXp` til `sessionXp.xp`, så tallet alltid ender på den lagrede XP-en.
- **Sjekk:** `npm run type-check` og `npm run build` rene.

## Review Focus

1. **En prestasjon som ikke lenger finnes i lista** (lagret id uten definisjon): ingen kort, men XP-en er med i sluttallet (Task 1, steg-sjekken; Task 3, sluttall).
2. **Mange brikker eller prestasjoner** (10+ av hver): hele forløpet holder seg rundt 10 sekunder (Task 1, tempo-sjekken).
3. **Økt uten prestasjoner:** ingen rad, ingen prikker og ingen tom luke (Task 3, nettleser-sjekken).
4. **«Fortsett» midt i tellingen:** øyeblikket lukkes, og ingen telling, vibrasjon eller rulling fortsetter etterpå (Task 3, nettleser-sjekken).
5. **Loddrett sveip som starter på rada på iPhone** flytter ikke siden bak, mens sidelengs sveip blar i rada (Task 2; må testes på telefon, Playwright kan ikke etterligne iPhone-scroll på Windows).

---

### Task 1: Steg og tempo som ren funksjon

**Files:**
- Create: `src/composables/sessionXpMomentSteps.ts`
- Check: `<scratchpad>/check-moment-steps.ts` (ikke i repoet)

**Interfaces:**
- Produces:
  - `type SessionXpMomentStep = { kind: "chip"; entry: WorkoutSessionXpEntry; xp: number } | { kind: "achievement"; achievement: LevelAchievement; xp: number }`
  - `buildSessionXpMomentSteps(entries: WorkoutSessionXpEntry[], achievements: LevelAchievement[]): SessionXpMomentStep[]`: brikkene i lagret rekkefølge (alt som ikke er `kind === "achievement"`), så prestasjonene i lagret rekkefølge. En prestasjonspost uten kort i `achievements` (matchet på `achievementId` mot `achievement.id`) blir ikke et steg. `xp` er postens egen `xp`.
  - `type SessionXpMomentPacing = { chipCountMs: number; chipPauseMs: number; achievementCountMs: number; achievementPauseMs: number }`
  - `getSessionXpMomentPacing(chipCount: number, achievementCount: number): SessionXpMomentPacing`: tallene fra Global Constraints, skalert ned likt (telling og pause med samme faktor) når en gruppe ville gått over taket sitt. Faktoren er `min(1, tak / (antall × (telling + pause)))`, og 0 av en gruppe gir grunntallene.
- Bare typeimporter (`import type`) fra `@/types/workout` og `./levelAchievements`.

- [ ] **Step 1: Skriv sjekken** i scratchpad (Node 22 kjører `.ts` med `--experimental-strip-types`), med `node:assert/strict`:

```ts
import assert from "node:assert/strict";
import { buildSessionXpMomentSteps, getSessionXpMomentPacing } from "C:/git_privat/lift-workout-app/src/composables/sessionXpMomentSteps.ts";

const entry = (kind, xp, achievementId = null) => ({ kind, name: "", amount: 0, recordKind: null, achievementId, xp });
const card = (id, xp) => ({ id, icon: "", title: id, description: "", tier: "common", xp, isEarned: true, earnedAt: null, sessionId: null });

// Chips first in saved order, then achievements; an id without a card is no step
const steps = buildSessionXpMomentSteps(
  [entry("session", 100), entry("achievement", 1000, "first-workout"), entry("minutes", 315), entry("achievement", 1000, "gone-id"), entry("strengthSets", 450)],
  [card("first-workout", 1000)],
);
assert.deepEqual(steps.map((step) => step.kind), ["chip", "chip", "chip", "achievement"]);
assert.deepEqual(steps.map((step) => step.xp), [100, 315, 450, 1000]);

assert.deepEqual(getSessionXpMomentPacing(5, 3), { chipCountMs: 420, chipPauseMs: 160, achievementCountMs: 650, achievementPauseMs: 700 });
assert.deepEqual(getSessionXpMomentPacing(0, 0), { chipCountMs: 420, chipPauseMs: 160, achievementCountMs: 650, achievementPauseMs: 700 });

// Ten of each stay within the caps (3 500 ms and 6 000 ms)
const many = getSessionXpMomentPacing(10, 10);
assert.ok(10 * (many.chipCountMs + many.chipPauseMs) <= 3500 + 1);
assert.ok(10 * (many.achievementCountMs + many.achievementPauseMs) <= 6000 + 1);
assert.ok(many.achievementCountMs > 0 && many.achievementPauseMs > 0);
console.log("ok");
```

- [ ] **Step 2: Kjør den og se at den feiler:** `node --experimental-strip-types <scratchpad>/check-moment-steps.ts`. Forventet: feil fordi fila ikke finnes.
- [ ] **Step 3: Skriv `sessionXpMomentSteps.ts`** med signaturene over. Konstantene står øverst i fila, med navn som sier hva de er (`CHIP_COUNT_MS`, `CHIPS_MAX_MS` osv.).
- [ ] **Step 4: Kjør sjekken igjen.** Forventet: `ok`. Så `npm run type-check`. Forventet: ingen feil.

### Task 2: Scroll-låsen slipper gjennom sidelengs sveip

**Files:**
- Modify: `src/composables/useBodyScrollLock.ts`

**Interfaces:**
- Signaturen til `useBodyScrollLock` er uendret.

- [ ] **Step 1:** Når låsen holdes med `panel`, lytt også på `touchstart` (passiv) og husk hvor fingeren startet (`clientX`, `clientY`). Fjern lytteren når låsen slippes, som for `touchmove`.
- [ ] **Step 2:** I `onTouchMove`, før dagens sjekk: finn nærmeste element fra `event.target` opp til panelet som kan scrolle sidelengs (`scrollWidth > clientWidth` og `overflow-x` er `auto` eller `scroll`). Finnes det, og bevegelsen er mer sidelengs enn loddrett (`|dx| >= |dy|` fra startpunktet), slipp sveipet gjennom (`return`). Ellers gjelder dagens regel. Oppdater kommentaren øverst i fila med én setning om unntaket.
- [ ] **Step 3:** `npm run type-check`. Forventet: ingen feil.

### Task 3: Øyeblikket teller opp og viser prestasjonene i en rad

**Files:**
- Modify: `src/components/SessionXpMoment.vue`
- Modify: `DESIGN.md` (avsnittet «Øyeblikket etter økta»)
- Check: `<scratchpad>/finish-session-check.mjs` (finnes fra før, utvides)

**Interfaces:**
- Consumes: `buildSessionXpMomentSteps`, `getSessionXpMomentPacing` (Task 1). `getLevelProgress`, `getLevelEntryText` fra `levelRules.ts`. `LevelSessionXp` fra `useLevel.ts` (`before.totalXp`, `entries`, `achievements`, `xp`).

- [ ] **Step 1: Fjern det gamle forløpet:** `RingLap`, `buildLaps`, `animateLap`, `playRing`, `finalLap`, `skipRing`, `showNextCard`, `cardIndex`, `card`, `proceed`, `MS_PER_TURN`, `MIN_RING_MS`, `MAX_RING_MS`, `LEVEL_UP_PAUSE_MS` og `MAX_PAUSE_TOTAL_MS`. `waitForSessionXp`, `buildSessionLine`, kjøringsnummeret (`currentRun`/`isStale`), `wait` og `clearTimers` blir.
- [ ] **Step 2: Ny tilstand:**
  - `xpBefore` (`sessionXp.before.totalXp`), `levelBefore` og `countedXp` (ref, starter på 0);
  - `progress = computed(() => getLevelProgress(xpBefore + countedXp))`;
  - ringen: `ringLevel` = `progress.level`; `ringBase` = `before.share` så lenge nivået er det samme som før økta, ellers 0; `ringShare` = `progress.share`. `baseDash`, `gainDash`, `gainOffset`, `hasBase` og `hasGain` beholdes og leser disse;
  - `isCounting` (ref), `litChipCount` (ref), `shownCards` (ref, `LevelAchievement[]`) og `activeCardIndex` (ref);
  - linja: mens `isCounting` er sann, «Nytt nivå!» når `ringLevel > levelBefore`, ellers `toNextLevelText(progress)`. Etterpå `buildSessionLine(sessionXp)`.
- [ ] **Step 3: Telling:** `countUp(xp: number, ms: number, run: number): Promise<void>` flytter `countedXp` med `xp` over `ms` med `easeOutCubic` i `requestAnimationFrame`, og avbryter når kjøringen er gammel. Et nytt nivå under tellingen gir `vibrate([100, 50, 100])` (en `watch` på `ringLevel` mens `isCounting`).
- [ ] **Step 4: `runSession`:** vent på XP som i dag, åpne (vibrasjon 100 som i dag), bygg stegene og tempoet. Pause 450 ms. Hver brikke: `litChipCount += 1`, tell, pause. Pause 650 ms før første prestasjon. Hver prestasjon: legg kortet bakerst i `shownCards`, rull rada til det nye kortet (`scrollTo` på rada med kortet midtstilt, `behavior: "smooth"`), `vibrate([60, 40, 60])`, tell, pause. Til slutt `countedXp = sessionXp.xp` og `isCounting = false`. Brikkene bygges som i dag med `getLevelEntryText(entry).chip`, men fra stegene.
- [ ] **Step 5: Redusert bevegelse:** under `prefers-reduced-motion: reduce` hopper `runSession` rett til sluttilstanden (`countedXp = sessionXp.xp`, alle brikker tent, alle kort i `shownCards`, `isCounting = false`) og vibrerer `[100, 50, 100]` bare ved nytt nivå.
- [ ] **Step 6: «Fortsett»** kaller `close()` direkte, også midt i tellingen.
- [ ] **Step 7: Template:**
  - brikkene får klassen `moment__chip--lit` for indeks `< litChipCount`;
  - rada (`ref="cardRowEl"`, klasse `moment__cards`) vises bare når `shownCards` ikke er tom, med ett `moment__card` per kort (`moment__card--new` på det siste mens `isCounting`). Rada har `@scroll` som setter `activeCardIndex` til kortet nærmest midten;
  - prikkene vises fra to kort: én `<button>` per kort (klasse `moment__dot`, `moment__dot--active` for `activeCardIndex`, `aria-label="Prestasjon 2 av 3"`) som ruller til kortet sitt;
  - `<Transition name="moment-card">` rundt kortet fjernes, og `aria-live="polite"` flyttes til rada.
- [ ] **Step 8: Stil:**
  - `.moment__cards`: `display: flex`, `gap: 0.5rem`, `overflow-x: auto`, `scroll-snap-type: x mandatory`, `overscroll-behavior-x: contain`, skjult scrollbar, `width: 100%`;
  - `.moment__card`: `flex: 0 0 82%`, `scroll-snap-align: center`, og innglidning fra høyre ved innsetting (`@keyframes`, 0,42 s, `translateX(60px) scale(0.96)` → ingen);
  - `.moment__card--new`: grønn kant/glød;
  - brikker og prikker etter Global Constraints;
  - under `prefers-reduced-motion: reduce` glir ikke kortene inn, og brikkene løftes ikke.
- [ ] **Step 9: `DESIGN.md`:** skriv om punktene i «Øyeblikket etter økta» om ringen (følger tallet, ingen grense på 2,6 s), tallet (telles fra +0, brikkene først, så prestasjonene), prestasjonene (rad som bygges, 82 %, prikker som knapper, sveip) og «Fortsett» (lukker alltid). Rett «+750» til «+1 000».
- [ ] **Step 10:** `npm run type-check` og `npm run build`. Forventet: ingen feil.
- [ ] **Step 11: Nettleser-sjekk** med testbrukeren mot dev-serveren som kjører (5173; finnes ingen, start `npx vite --port 5180 --strictPort` og stopp den etterpå). Før kjøringen: sjekk i Supabase hvilke prestasjoner testbrukeren mangler, og logg sett som gir minst to (for eksempel 1 rep × 100 kg på Benkpress for «1RM på 1 øvelse» og en rekord). Utvid `finish-session-check.mjs` med tre måter å kjøre på, én fullført økt per kjøring:
  - `full`: les `.moment__xp` hvert 100. ms i 12 s. Første verdi er «+0 XP», verdiene synker aldri, og siste verdi er lik XP-en som er lagret på økta (Supabase). Antall `.moment__chip--lit` og `.moment__card` øker over tid, kortene kommer ett og ett, `.moment__dot` finnes fra to kort, og `.moment__number` endrer seg ved nytt nivå. Etterpå: et trykk på andre prikk endrer `.moment__dot--active` og `scrollLeft` på rada. «Fortsett» lukker.
  - `close-early`: trykk «Fortsett» etter 2 s. Forventet: `.moment` er borte innen 0,5 s og er fortsatt borte 3 s senere.
  - `reduced` (`reducedMotion: "reduce"`): første avlesning viser sluttallet, alle brikker er tent, og alle kort ligger i rada. Har økta ingen prestasjoner, finnes ingen `.moment__cards` og ingen `.moment__dot`.

  Ta skjermbilder midt i og på slutten av `full` og se på dem.
- [ ] **Step 12:** Ingen commit. Si at løsningen er klar for Eivinds test på telefonen, med Review Focus 5 (sveip i rada på iPhone) som det han må sjekke selv.
