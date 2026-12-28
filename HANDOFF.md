# HANDOFF

Rules version: 1.21
Inventory: 2026-12-20
Project language: English (product text and README; default for new projects, the user has not chosen otherwise)
Publishing method: GitHub Pages from main, root folder, at https://redipod.trythis.one/ (CNAME file in the repo; DNS owned by trythis-infra). A push to main publishes (on since 2026-12-21, checked in the cloud browser). The old address https://badbagel47.github.io/redipod/ should redirect once the custom domain is set.

## Syfte

En lättanvänd app som gör inspelat poddljud redo att publicera: mindre rumseko, jämna nivåer, klippning och export. Så nära studioljud det går utan att rösterna låter bearbetade.

## Nuläge

- 2026-12-28: Stop och Continue för studioljudet, Cancel när en fil öppnas och genom hela exporten (F-066, F-067). Tester: tests/edits.mjs, editing.py, smoke.py, steady.py (inget får blinka eller hoppa) och stop.py; kan köras samtidigt.
- 2026-12-28: Edits visar alla ändringar i grupper (F-061, `renderEditsList`), och listor ritas om med `keepRows` i `js/keep.js` så att inget blinkar (B-060). Nya listor ska använda den.
- 2026-12-27: Försvunna röster visas som Lost voice i To check (F-054, `lost.js`), Quiet, Loud och Laugh bara under More (B-059). Justeringar öppnas med ett klick i ljudvågen, med kontrollerna under den (`renderDock`), egen uppspelning (`playRange`) och tidskod i klockan (`editClock`) (F-055 till F-058).
- 2026-12-27: Taket i mp3-exporten är −2 dB så att toppen håller sig under −1 efter kodningen (B-048).
- 2026-12-27: Uppskattad andel av pratet per röst bredvid röstnamnen (F-053, `share.js`, `renderShares` i main.js).
- 2026-12-26: To check visar mycket färre ställen, bedömda i det färdiga ljudet (B-050, `judge.js`). Ett valt ställe zoomas in och markeras, och markeringens kanter går att dra (F-051, `focusPlace` i main.js, `dragEdge` i wave.js).
- 2026-12-26: Sektioner kan flyttas (F-037). Ordningen räknas fram av `Edits.order()` ur `state.moves`; tidslinjen ritas i den ordningen (`WaveView.spans()`).
- 2026-12-26: Mindre eko i ekiga inspelningar (B-042), steg 2 uppdelat på processor och grafikdel (F-033, `echo-cpu.js` och `echo-worker.js`), hostningar i To check (F-040), spardialog före export (F-041).
- 2026-12-26: Nya redigeringsverktyg: Find start, Find end, tystnad i tidslinjen (även slutet), Shorten pauses, tysta en markering, varning för mickplacering. Redigeringslistan bygger på `Edits.timeline()`, en lista av bitar i ordning, som förberedelse för att flytta sektioner (F-037). Snabba tester: tests/edits.mjs och tests/editing.py.
- 2026-12-26: Ny ekoborttagning (NVIDIA RE-USE, WebGPU) som steg 2 för alla avsnitt, med skydd, och rätt mickblandning när mickarna hör båda rösterna (F-032, B-029). Testas i smoke.py med en ersättare för grafikdelen; med `?gpu=any` körs den riktiga modellen i mjukvara (cirka 5 min per 2 s ljud).
- 2026-12-25: Export ger bara studioljudet och väntar på bearbetningen om den inte är klar (B-027).
- 2026-12-22: To check-listan har inget tak längre och ett val Fewer/More (F-025).
- 2026-12-22: Bearbetningen sparas med projektet och fortsätter där den slutade (F-020). MP3-exporten landar på målnivån (B-021). Förvalskorten rättade (B-019).
- 2026-12-21: Original spelas i stereo som inspelat (B-022), eftersom monoblandningen av mickarna lät metallisk. Linjering av mickarna i det bearbetade ljudet finns men är avstängd och parkerad (F-023, 2026-12-25).
- 2026-12-21: Kortkommandon (F-018) med egna tangenter och säkerhetskopia av inställningar. Appen flyttad till https://redipod.trythis.one/.
- 2026-12-21: Studioljudet finns i webbappen (F-007, F-008, F-013). Den tunga delen körs en gång per inspelning i workers, den lätta delen medan man lyssnar. Original/Processed med samma ljudstyrka (B), tre reglage med mått, Advanced med musikskydd, To check-lista med lokala justeringar, automatisk slutpunkt. Beskrivning och kontrollmätningar: docs/plan.md, avsnittet om ljudkedjan i webbappen.
- 2026-12-21: Projekt sparas i webbläsaren (F-009): projektlista på startsidan, autospar, säkerhetskopia (.redipod) som öppnas som en inspelning, byt namn, ta bort med Ångra, varningar för inspelningsproblem, senaste ljudinställningar och röstnamn återanvänds.
- 2026-12-21: Helt avsnitt 1 kört i appen (headless Chromium, 2 workers på 2 långsamma kärnor): bearbetning 17,6 min, export 82 s. Exporten stämmer med ljudtestets v2-fil (korrelation 0,996–0,999, nivå inom 0,07 dB, samma längd). Exporten hamnade på −19,6 LUFS, nu justerad så att den landar på målet. Inte provat på användarens Mac.
- tests/smoke.py klarar hela flödet med genererat ljud: studioljud, reglage, B, klipp, lokal justering, export mp3/wav, förval, projekt efter omladdning, säkerhetskopia, ta bort och ångra.
- Ljudtestets prototyp och skripten som kontrollerade webbversionen mot den (experiments/port-check) ligger på branchen claude/sound-test ([wip], ska inte mergas). Testljud från podden finns inte i repot.

## Nästa steg

1. Användaren provar på sin Mac: Episod 6 med mindre eko (B-042, ingen ny körning av steg 2 behövs), tiden för steg 2 i ett nytt avsnitt (F-033, var cirka 15 min för 34 min), hostningar (slutet av Episod 5 utlovat som test) och redigeringsverktygen. Sedan beslut om valet Previous ska tas bort.
2. B-044: testa spardialogen vid Export i Brave.
3. Användaren lyssnar på Lost voice i hela ep 6 (F-054): är antalet lagom och är ställena riktiga? Gränserna finns i `LOST` i `js/engine/lost.js`.
4. Användaren provar appen på sin Mac: tid för bearbetning, minne, sparad bearbetning.

## Decisions

Användarens beslut 2026-12-20:

- Inga inköp till produktionen: inga betalda program, abonnemang eller molntjänster.
- Podden har ingen reklam idag men kan få det. Allt som används måste därför tillåta kommersiellt bruk.
- Appen ska kunna släppas som öppen källkod om den blir bra. Det räcker att den fungerar för användaren till en början.
- Naturliga röster går före helt ekofritt ljud. Det som stör mest är röster som låter bearbetade.
- Intro, outro och musik ingår inte i dagsläget.
- Appen är på engelska, eftersom den kan släppas publikt (2026-12-21).
- Eget utseende för appen, med standardfixarna från WEB.md (2026-12-21).
- Gränssnitt (2026-12-21): en gemensam ljudvåg med färg per röst, ljust/mörkt följer datorn, rösterna kan namnges (sparas lokalt). Inspiration från befintliga program går bra, men inga kopior.
- Plattform: webbapp, all bearbetning lokalt i webbläsaren (2026-12-21).
- Export är oftast mono mp3, 96 kbps. Användaren hörde ingen skillnad mot 128 kbps i ljudtest 4, så 96 behålls.
- Ljudet utgår från versionen Mindre eko i ljudtest 3 (docs/plan.md).
- Hellre eko än konstig röst, även i skratt.
- Tystnaden i slutet ska vara helt tyst. Antal sekunder är inte bestämt, 2 används tills vidare.
- Appen släpps under MIT-licens; delar från andra projekt behåller sina egna licenser (användarens beslut 2026-12-21).
- Den tunga bearbetningen sparas i webbläsaren (cirka 1,4 GB per timme ljud) så att projekt öppnas direkt och avbruten bearbetning fortsätter; varje projekt kan frigöra sitt utrymme (användarens beslut 2026-12-22, F-020).
- To check-listan (2026-12-22, F-025): inget tak och inget fast antal per sort. Alla ställen som är tydligt relevanta tas med, även om de är många; inget tas med bara för att fylla listan.
- Ekoborttagning (2026-12-26, F-032): NVIDIA RE-USE för alla avsnitt, alltid med skrattskydd. Generativa modeller som återskapar rösten (vibr) används inte, de låter robotaktiga.
- Början och slutet klipps med knappar som användaren trycker på, inte automatiskt (2026-12-26, F-034).
- Ljudet är klart som det är (2026-12-26): NVIDIA-modellen med skydd och ekorättning (varianten Mjukare), i mono. Stereo med rösterna isär och den utjämnade varianten Naturlig är provade och bortvalda.
- Röst som ibland försvinner i ep 6 (B-049): appen ändras inte, ställena justeras för hand. Får tas upp igen om det behövs (användarens beslut 2026-12-27).
- To check, Fewer (2026-12-27, B-059): bara försvunna röster, hostningar och smällar. Högt, lågt och skratt finns under More.
- Justeringar (2026-12-27): kontrollerna direkt under ljudvågen, en del spelas en gång med Repeat som val, och en skriven tidskod gäller det färdiga avsnittets tid.
- To check är det appen hittat, Edits är allt som ändrats, även ljudjusteringar (2026-12-28, F-061).
- Stoppas studioljudet sparas det som är klart, och Continue fortsätter där det slutade (2026-12-28, F-066).
- Röstandelen räknas på talet i det färdiga avsnittet, utan pauser, och visas bredvid röstnamnen (2026-12-27, F-053).
- Export ger bara studioljudet, aldrig originalet. Trycker man Export innan bearbetningen är klar väntar exporten och körs när den är klar (användarens beslut 2026-12-25, B-027).
- Förval och projekt sparas i webbläsaren utan cookie-ruta, eftersom inget lämnar datorn (användarens beslut 2026-12-21).

## One-time actions

- GitHub Pages från main, rotmappen: på (påslaget av användaren, kontrollerat 2026-12-21).
- Egen adress redipod.trythis.one (2026-12-21): DNS klar (trythis-infra), CNAME-filen i repot tog adressen i bruk. https fungerar och den gamla adressen skickar vidare. Enforce HTTPS på (användaren 2026-12-22).
- Projekt sparas per adress i webbläsaren. Projekt sparade på den gamla adressen syns inte på den nya; flytta dem med säkerhetskopia (.redipod).

- Secret scanning med push protection och Dependabot security updates: på (kontrollerat 2026-12-20).
- Dependabot alerts: läsbara från agentens miljö, inga öppna larm (2026-12-25). Secret scanning-larm kan inte läsas därifrån.
- Pekfil: CLAUDE.md finns. Påminnelse om go-ahead-regeln (.claude/settings.json från mallen i agent-rules): väntar på användaren, agentens miljö tillåter inte att den skrivs (2026-12-25).
- CodeQL: arbetsflöde .github/workflows/codeql.yml tillagt 2026-12-21 (avancerad setup, mappen vendor undantagen). Första körningen lyckades 2026-12-21. Larmen kan inte läsas från agentens miljö; de syns under Security i repot.

## Miljö

- 2026-12-20: Agenten kan pusha till main. GitHub nås bara för anslutna repon, inte konto-övergripande.
- 2026-12-27: Agenten kan inte ta bort brancher själv (GitHub svarar 403). Skriv dem i .github/archive-branches.txt och pusha till main först; arbetsflödet archive-branches.yml tar bort dem (F-052). claude/sound-test ska behållas.

## Documentation map

- Designskisser (privat Design-artefakt, 2026-12-21): https://claude.ai/artifact/MqTMxcLPhFQFgGnVDSLs5x – A mörk med checklista under, B ljus med sidopanel, C reglage under och checklista till höger med översikt och zoom, start och analys. Vald riktning: C (2026-12-21). Klipp ligger kvar markerade (Show som standard, Fold som val) och reglagen visar mått. Checklistan visar även starka ställen, inte bara skratt.

- [docs/plan.md](docs/plan.md): bakgrund, ljudkrav, upplägg, risker och testplan
- [BACKLOG.md](BACKLOG.md): backlog och körförslag
