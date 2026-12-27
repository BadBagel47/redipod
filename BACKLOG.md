# BACKLOG

Prefix: B- (bugg), F- (funktion), D- (planering/design). En gemensam nummerserie.
Bakgrund och ljudkrav: [docs/plan.md](docs/plan.md)

## Proposed runs

Prioriterat för: det användaren senast bad om

- **A** – stark modell, medel nivå – Enklare justeringar i tidslinjen
  - F-055 – Klicka på en justering i tidslinjen och dra i kanterna för att ändra längden, även för tystade partier
  - F-056 – Spela bara den markerade justeringen
  - F-057 – Visa kontrollerna intill markeringen i stället för i högerspalten
  - F-058 – Skriv en tidskod för att ställa spelhuvudet där
  - Fråga (F-056): Ska den spelas en gång eller om och om igen? Rekommendation: en gång, med en Repeat-knapp bredvid.
  - Fråga (F-057): Var ska kontrollerna ligga? Rekommendation: direkt under ljudvågen, i höjd med markeringen, så att de aldrig täcker ljudvågen.
  - Fråga (F-058): Vilken tid ska tidskoden gälla? Rekommendation: det färdiga avsnittets tid, samma som klockan vid Play och den exporterade filen.
- **B** – stark modell, hög nivå – Röster som dämpas av misstag
  - F-054 – En egen sort i To check för ställen där en röst försvinner, i avsnitt där båda mickarna hör båda rösterna; ställen nära varandra slås ihop
  - B-059 – Visa Quiet, Loud och Laugh bara i More, så att Fewer visar det som verkligen behöver åtgärdas
  - Fråga (B-059): Ska de tre sorterna flyttas till More eller tas bort helt? Rekommendation: flyttas till More.

Agentens förslag: F-043 (fungera bra för fler inspelningar)

## Open

| ID | Prioritet | Status | Beskrivning |
|---|---|---|---|
| B-044 | Medel | Öppen, väntar på test i Brave | Spardialogen kommer inte direkt när användaren trycker på Export (2026-12-26, F-041). Trolig orsak: webbläsaren saknar showSaveFilePicker (Brave har den avstängd som standard; Safari och Firefox saknar den). Ska testas med Brave (användaren 2026-12-27). Test: Export som vanligt, sedan igen med brave://flags/#file-system-access-api på Enabled och Brave omstartad. Kontrollera även att det inte är en gammal sparad version av sidan. |
| F-054 | Medel | Öppen, väntar på go-ahead | Ställen där en röst dämpas av misstag finns inte i To check (användaren 2026-12-27: "Ställen som vi tittat på där rösterna dämpas av misstag finns dock inte med där. Går det, eller är det svårt att urskilja?"), t.ex. 18:46 och 19:43 i ep 6 (B-049). I dag hittas bara tal som försvinner helt (`vadIn` hög, `vadOut` låg i flags.js); när den andra rösten fortsätter märks inget. Hål i spektrum räcker inte: 120 ställen över 6 dB på 12,5 min, och 18:46 avviker inte från resten. Ny idé: undersök det borttagna ljudet (mix minus modellens utgång) och ta med stället om det är tydligt tal med en annan tonhöjd än rösten som är kvar (vid 19:43 cirka 190 Hz, den ljusa rösten). Bör gå att räkna på det sparade resultatet utan ny körning av steg 2. Svagt när rösterna har liknande tonhöjd. Ändrar inte ljudet, så beslutet i B-049 gäller. Undersökt 2026-12-27 (docs/plan.md): riktningen mellan mickarna är ett bättre mått än tonhöjden; 19:43 hittas, 18:46 inte. Användaren har lyssnat på de tolv tydligaste: 2, 4, 6, 7, 11 och 12 är tydliga, "men det märks mindre även på några andra". 6 och 7 är samma ställe. Målet minst hälften är alltså nått. |
| F-055 | Medel | Öppen, väntar på go-ahead | "Jag skulle vilja kunna redigera längden på inlagda adjustments" (användaren 2026-12-27). Kanterna går redan att dra, men bara när justeringen är öppnad i To check (F-051, `resizeAdj`); inget i tidslinjen visar det och bandet går inte att välja där. Tystade partier (`mute`) finns inte i `checkItems` och går inte att ändra alls. |
| F-056 | Medel | Öppen, väntar på go-ahead | "Och välja att endast spela markerad adjustment" (användaren 2026-12-27). I dag spelar Listen från 1 s före och fortsätter. |
| F-057 | Medel | Öppen, väntar på go-ahead | "När jag gör en ajdustment vore det bra om kontrollerna fanns närmare markeringen, nu ligger de i spalten till höger" (användaren 2026-12-27). Panelen (`adjPanel`) ligger i To check-listan. |
| F-058 | Medel | Öppen, väntar på go-ahead | "Jag skulle vilja kunna ställa hvuudet vid en vald tidskod" (användaren 2026-12-27). Klicka på klockan och skriv t.ex. 19:43. Klockan visar det färdiga avsnittets tid (`keptPosition`), men linjalen och To check visar inspelningens tid, så de skiljer sig när något är klippt i början. `Edits.whereIs()` räknar om. |
| B-059 | Medel | Öppen, väntar på go-ahead | Quiet och Loud i To check pekar ut ställen som inte behöver åtgärdas (användaren 2026-12-27 om B-050: "var inga direkta fel som jag tyckte behövde åtgärdas. De som du hittat här är större fel", om försvunna röster i F-054). Förslag: Fewer visar försvunna röster, tal som försvinner helt, hostningar och Bang; Quiet, Loud och Laugh visas bara i More. |
| F-043 | Medel | Agentens förslag | Gör ljudkedjan mindre beroende av användarens egna avsnitt (fråga från användaren 2026-12-26). Fasta värden som är inställda på ep 1–2: tonkurvan per röst (EQ i mix.js) och mickarnas nivåskillnad (BIAS 1,5 dB). Gränserna för skydden i steg 2 är inställda på utdrag ur ep 1, 3, 5 och 6. Åtgärd: mät tonkurva och mickskillnad i varje inspelning, och prova hela kedjan på fritt licensierade inspelningar med andra röster, rum, mickar och antal personer. Ep 2 och 4 kan användas som kontroll, de har inte använts för inställningarna i steg 2. |
| D-003 | Hög | Klar 2026-12-21 | Plattform: webbapp eller Mac-app. Rekommendation: webbapp, om D-002 visar att lättare metoder räcker. Utseende beslutat: eget, med standardfixarna från WEB.md. |

## Parkerat

- F-023 – Linjera mickarna i tid innan de blandas i det bearbetade ljudet. Parkerad av användaren 2026-12-25. Byggt men avstängt (`align: true` i ljudinställningarna): mätningen hittade ingen tydlig kamfiltrering i det bearbetade ljudet (andra micken ligger cirka 18 dB lägre), och linjeringen ändrade ljudet med 19 %. Användaren kände inte till jämförelseklippen från 2026-12-21; de finns inte kvar. Tas upp igen om det bearbetade ljudet låter metalliskt.
- F-011 – Klippning via text, borttagning av utfyllnadsord och automatiska pauser
- F-012 – Intro, outro och musik
- F-017 – Separata spår i ljudvågen, ett per mick. Valt bort till förmån för en gemensam ljudvåg med färg per röst (2026-12-21).
- F-016 – Klädprassel, munljud, andning och brum. Inte hört i avsnitten än (2026-12-21). Tas upp om det dyker upp, med exempel att testa på.
- F-015 – Plugin till DaVinci Resolve (VST3/AU) för klipp. Kräver att ljudmotorn hålls separat från appens gränssnitt. Bearbetningen behöver se hela klippet i förväg, så plugin-varianten blir troligen analysera, sedan cachea eller bouncea i Resolve.

## Done

- 2026-12-27: B-048 klar. Toppen i exporterad mp3 blev −0,5 dBFS i hela ep 6. Taket är nu −2 dB för mp3 och fortfarande −1 dB för wav (`doExport`, `finishTrack`). Mätt på sju röster från LibriSpeech: kodningen höjer toppen med upp till 0,8 dB (mest vid 64 kbps), och med det nya taket hamnar alla under −1,7 dB. Ljudstyrkan i förvalen är oförändrad; egna förval på −14 LUFS blir 0,1–0,5 dB svagare. smoke.py kontrollerar toppen. Inte mätt på ep 6 igen.
- 2026-12-27: F-052 klar. Arbetsflödet archive-branches.yml tar bort brancherna i .github/archive-branches.txt. claude/fervent-maxwell-fh84lo är borttagen; claude/sound-test behålls.
- 2026-12-27: F-053 klar. "Skulle vilja ha med där man ser uppskattad procent som rösterna tar upp i podden" (användaren). Bredvid varje röstnamn står "~63 % of talk" när steg 1 av bearbetningen är klart (`js/engine/share.js`). Räknar bara tal i det färdiga avsnittet, utan pauser och tystade partier, och ändras när något klipps eller ångras. När båda pratar samtidigt delas tiden som i mixen. Visas inte för mono, eller när mickarna hör båda och rösterna inte går att skilja åt. Provat på LibriSpeech (CC BY 4.0) med två röster i ordning och omvänd ordning, en mick per person och delade mickar: rösten följer med när de byter plats, avvikelsen mot känd klipplängd 3–6 procentenheter, mest för att personerna pausar olika mycket.
- 2026-12-27: B-049 avslutad utan ändring av appen (användarens beslut). Ställena justeras för hand: markera, Adjust, Echo reduction here −50 %. Tas upp igen om det behövs. Ursprunglig beskrivning: Den kvinnliga rösten försvinner i den exporterade ep 6 när båda pratar tätt eller samtidigt (användaren 2026-12-26: 18:46 och 19:43). Hon hörs bättre i originalet och i mixen utan modellen, alltså tappas hon i modellsteget. Att lägga tillbaka rösten på utpekade ställen (Tvåsteg och två starkare varianter) gav ingen påtaglig skillnad. Ny prototyp: modellen dämpar bara delvis medan någon pratar (Halv, Hög), se docs/plan.md. Tills vidare: markera stället, Adjust, Echo reduction here −50 %.
- 2026-12-27: D-001 klar, eftersom användaren har bestämt att ljudet är klart som det är. Tas upp igen om det behövs. Välj metoder för eko, läckage och nivåer. Kontrollera licens för både kod och modellvikter (gratis, kommersiellt bruk, får spridas vidare). Bygg ett testflöde och prova det på fritt licensierat tal.
- 2026-12-27: D-002 klar, av samma skäl. Ljudtest på riktigt material enligt docs/plan.md.
- 2026-12-26: B-050 klar. To check bedömer Quiet, Loud och Laugh i det färdiga ljudet (`js/engine/judge.js`) i stället för i inspelningen. Fewer: Quiet minst 8 dB under vanligt tal, Loud och Laugh minst 6 dB över. More: 6 respektive 4 dB. Försvunnet tal, Bang och hostningar visas som förut. Utdragen omräknat till 34 min: Fewer från 53 till cirka 6, More från 105 till cirka 19. Räknas ut när projektet öppnas; ingen ny bearbetning behövs.
- 2026-12-26: F-051 klar. "Skulle vi även kunna zooma in tidslinjen så att det går snabbare att se stället? Kan du även göra en markering, så kan man justera den själv" (användaren). Ett ställe som väljs i To check zoomas in (minst 6 s, annars tre gånger ställets längd) och markeras. Kanterna går att dra på alla markeringar; en justering följer med, som ett ångra-steg. Reglagen, Cut out och Make silent gäller markeringen. Show all visar hela avsnittet. Lyssna börjar 1 s före i det färdiga avsnittet, även i en flyttad del.
- 2026-12-26: B-046 avslutad utan ändring. Användaren behåller dagens ljud: varianten Naturlig lät inte mindre metallisk och hade mer eko.
- 2026-12-26: F-047 nekad av användaren (rösterna lite isär i stereo): kändes inte bättre, och ljudet läckte ibland mellan höger och vänster.
- 2026-12-26: B-045 klar. Förloppsrutan har rubriken på egen rad och steg och tid på en rad under stapeln, med samma höjd hela tiden.
- 2026-12-26: F-037 klar. Markera, tryck Move och klicka där delen ska in (eller At the playhead). Varje flytt ligger i Edits och på tidslinjen med Put back, och kan läggas tillbaka för sig utan att senare ändringar försvinner. Klipp, tystnad och justeringar följer inspelningens tid. Piltangenterna hoppar nu i det färdiga avsnittets tid, även över klipp.
- 2026-12-26: B-042 klar. I ekiga inspelningar lägger skyddet tillbaka ljud svagare och med ekot dämpat, och starka ljud som modellen släpper igenom dämpas också (varianten Mjukare). Räknas på det sparade resultatet, så steg 2 behöver inte köras om. Samma ljud som lyssningsfilen (avvikelse −73 dB). Samtal i ep 1, 3 och 5 oförändrade.
- 2026-12-26: F-033 klar så långt det går att kontrollera här. Grafikdelen arbetar medan andra delar förbereds och avslutas, och överlappen är mindre (cirka 9 % mindre att räkna). Samma ljud som förut på provbiten. 16-bitars räkning på grafikdelen är inte gjord: den går inte att kontrollera i molnmiljön. Tiden på användarens Mac är inte mätt; `redipod.snd.n.timing` visar hur länge grafikdelen arbetat och väntat.
- 2026-12-26: F-041 klar. Namn och plats väljs när man trycker på Export (webbläsare med showSaveFilePicker), annars nedladdning som förut.
- 2026-12-26: F-040 klar. Hostningar söks i bakgrunden när studioljudet är klart (YAMNet) och visas i To check med Cut out och Make silent, även för Bang. Utdragen: ep 4 0:46 (säker), ep 6 1:14 (trolig), ep 1 0:19 (osäker, bara med More). Användaren har inte bekräftat ställena; slutet av ep 5 är nästa prov.
- 2026-12-26: F-034 klar. Find start flyttar starten till talet efter den längsta tydliga pausen i början och spelar upp; ett tryck till går till nästa. Find end sätter slutet där talet slutar. Slutet sätts inte längre automatiskt. Prov på utdragen: ep 2–6 rätt mönster direkt, ep 1 ger 0:22 först och 0:29 som nummer två.
- 2026-12-26: F-035 klar. Tystnaden i slutet syns och hörs i tidslinjen med uttoningen, går att dra, och tystnad som redan finns räknas in.
- 2026-12-26: F-036 klar. Insert silence (G) lägger 1 s vid spelhuvudet, dra i kanten för längden.
- 2026-12-26: F-038 klar. Shorten pauses kortar alla pauser över vald längd; alla eller enstaka kan läggas tillbaka i Edits.
- 2026-12-26: F-039 klar. Silence på en markering (M) gör den tyst med samma längd.
- 2026-12-26: F-030 klar. En notis vid öppning och en rad under Levels säger till när båda mickarna hör båda rösterna. Ger utslag för ep 6, inte för ep 1–5.
- 2026-12-26: F-032 klar i appen, inte provad på användarens Mac. NVIDIA RE-USE tar bort ekot i ett andra steg på datorns grafikdel, för alla avsnitt. Skydd för skratt, för den ena rösten när båda pratar samtidigt och för tal som annars försvinner. Advanced har Echo reduction method: New eller Previous (dagens metod, oförändrad). Previous används också om datorn inte klarar modellen. Valet Previous kan tas bort när användaren är nöjd med ett helt avsnitt; reserven bör vara kvar.
- 2026-12-26: B-029 klar. Inspelningar där mickarna hör båda rösterna känns igen, kanalerna linjeras och båda rösterna får egen nivå. En rad under reglagen säger när det används.
- 2026-12-25: D-031 klar (utredning). Version F vald: ny liten ekomodell på linjerade kanaler. Användaren: F och G mycket bättre än allt tidigare i ep 6, G stryper rösterna, F, I och J låter nästan lika. Vibr förkastad (robotaktig, hackig). Byggs in i F-032.
- 2026-12-25: B-027 klar. Exporten ger bara studioljudet. Trycker man Export innan bearbetningen är klar väntar exporten i exportrutan med förlopp och tid kvar, och kan avbrytas med Cancel, krysset eller Esc. Har bearbetningen stannat startas den om; misslyckas den exporteras inget och det sägs i rutan. Testat i tests/smoke.py.
- 2026-12-25: D-028 klar (utredning). Ep 6 låter ekigare än ep 1 för att inspelningen har mer rumseko: båda mickarna hör båda rösterna nästan lika starkt. Reglagen var lika och båda avsnitten exporterade med studioljud. Användaren lyssnade på två omgångar: rösterna låter inte robotlika, A, D och E är väldigt lika, bättre än utan ekoreducering men betydligt sämre än ep 1. Hur ep 6 spelades in går troligen inte att få reda på. Mätning: docs/plan.md. Fortsätter i D-031 och B-029.
- 2026-12-22: B-026 rättad, väntar på användarens siffror. Quiet-regeln räknade antal förlorade talramar i stället för andel och slog till på en enda förlorad ram på 32 ms; nu krävs att minst halva talet försvinner (More) eller 80 % i minst 1 s (Fewer). Svagt tal: 14/18 dB under det vanliga i 1/1,5 s. Laugh 2/3 s, Loud 13/16 dB, Bang 30/36 dB (More/Fewer). Sorterna i To check visar antal. Med Fewer gav Episod 1 79 och med More 140 före rättningen.
- 2026-12-22: F-025 klar. Inget tak per sort; varje kandidat får en svårighetsgrad, och Fewer (standard) visar bara tydliga fall medan More även visar gränsfall (ungefär de gamla gränserna). Valet sitter i To check-kortet och sparas i webbläsaren. Gränserna för Fewer är satta utan riktigt poddljud och kan behöva justeras efter användarens lyssning. Ett ställe behåller sin avbockning när man byter mellan Fewer och More; tidigare avbockningar kan ha nollställts av den nya nyckeln.
- 2026-12-22: F-024 klar. Kanterna på rutan i översiktsremsan har grepp och går att dra för att zooma; mitten flyttar som förut. Användaren har provat: greppen är bra (2026-12-22).
- 2026-12-22: B-021 klar. MP3-kodningen tar bort 0,4–0,5 dB (även ffmpegs egen LAME). Exporten provkodar 60 s från mitten, mäter förlusten och höjer nivån lika mycket. Testljudet landar nu på −19,0 LUFS.
- 2026-12-22: F-020 klar. Den tunga bearbetningen sparas del för del (cirka 26 s per del) i webbläsaren medan den blir klar. Ett färdigt projekt öppnas utan ny bearbetning, och ett avbrutet fortsätter där det slutade. Projektlistan visar "studio sound 25 %" eller "studio sound saved", och menyn har "Remove saved studio sound" med storleken. Sparat från en äldre version av ljudkedjan används inte (ENGINE_VERSION). Utrymme för borttagna projekt rensas vid nästa start.
- 2026-12-22: B-019 klar. Förvalskorten behåller sin höjd och raden bryts mellan värdena.
- 2026-12-21: B-022 klar. Original lät metalliskt i appen: båda mickarna blandades till mono, och de ligger 2,3–2,7 ms isär (kamfilter). Original spelas nu i stereo, en mick per sida, med samma ljudstyrka som det bearbetade.

- 2026-12-21: F-018 klar. Kortkommandon med vanliga tangenter: komma/Return/Home till början, punkt/End till slutet, ←/→ 5 s (Shift 30 s), ↑/↓ mellan ställena i To check med uppspelning strax före, C bockar av, I/O markering, S/E start- och slutpunkt, 0 hela avsnittet, ? visar alla. Egna tangenter i All shortcuts (lägg till, ta bort, standard), sparas i webbläsaren. Säkerhetskopia av inställningar (kortkommandon och egna förval) som fil, öppnas med Restore settings eller som en inspelning. Knapparna visar sitt kortkommando när man håller musen över dem.
- 2026-12-21: F-010 klar. MIT-licens för appen (LICENSE), README, licenslista för allt som ingår (vendor/README.md) och CodeQL vid varje push. Delar från andra projekt behåller sina egna licenser.

- 2026-12-21: F-009 klar. Projektlista på startsidan med status, öppna, byt namn, säkerhetskopia och ta bort med Ångra. Autospar i webbläsaren (originalfil och redigeringar). Senaste ljudinställningar och röstnamn används för nya projekt. Varningar för klippning, samma ljud i båda kanalerna, mono och mycket svag inspelning. Den tunga bearbetningen körs om när ett projekt öppnas.
- 2026-12-21: F-013 klar. Slutpunkten sätts automatiskt där talet slutar (taldetektering, skräpljud räknas inte), med uttoning 0,6 s. Bara om slutet inte satts för hand, och går att ångra. Med musikskydd räknas även musik.
- 2026-12-21: F-008 klar. Original/Processed med samma ljudstyrka (B), reglage Echo reduction, Voice balance och Keep original med mått, Advanced med musikskydd. To check-lista (Quiet, Loud, Bang, Laugh) med lyssna, bocka av och lokala justeringar som syns som band i ljudvågen. Egna markeringar kan justeras likadant.
- 2026-12-21: F-007 klar. Ljudkedjan från ljudtestet körs i webbläsaren och stämmer med v2-filen. Se docs/plan.md.

- 2026-12-21: F-014 klar i webbappen. Förval: färdiga och egna. Färdiga (förslag): Tal (mono mp3 96 kbps, -19 LUFS), Tal och musik (stereo mp3 192 kbps, -16 LUFS), Video (stereo, 48 kHz, -14 LUFS), Original för vidare arbete (wav utan volymanpassning). Ett förval styr även tystnad i slutet (F-013) och om musik ska skyddas. Egna förval sparas från de aktuella inställningarna och kan tas bort, med Ångra. Musikskyddet kommer med F-007.
- 2026-12-21: F-006 klar i webbappen. Export, med mono mp3 96 kbps som förval.
- 2026-12-21: F-005 klar i webbappen. Klippa början, slut och partier inuti, med mjuka övergångar och ångra.
- 2026-12-21: F-004 klar i webbappen. Öppna m4a, wav och mp3, visa ljudvågen per kanal och spela upp. Byggs så att fler än två kanaler kan läggas till.

- 2026-12-20: Repot uppsatt med plan, backlog och projektregler.
