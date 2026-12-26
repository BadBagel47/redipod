# BACKLOG

Prefix: B- (bugg), F- (funktion), D- (planering/design). En gemensam nummerserie.
Bakgrund och ljudkrav: [docs/plan.md](docs/plan.md)

## Proposed runs

Prioriterat för: mindre eko i avsnitt som Episod 6.

- **A** – stark modell, hög – Mindre eko när mickarna hör båda rösterna
  - B-029 – Känn igen sådana inspelningar och blanda mickarna rätt, så att nivåerna på rösterna stämmer
  - F-032 – Kör den nya ekomodellen på dem automatiskt; övriga inspelningar låter som idag
  - Fråga: Vilken modell, F, L eller NVIDIA (N, O)? Rekommendation: F, om ingen annan är tydligt bättre.
  - Fråga: Godta att modellens brus- och rumsljud i träningen bara anges som "offentliga källor"? Rekommendation: ja, vikterna släpps under MIT och taldatan är fri.

Agentens förslag: F-030 (varning för mickplacering)

## Open

| ID | Prioritet | Status | Beskrivning |
|---|---|---|---|
| D-001 | Hög | Pågår 2026-12-20, claude/sound-test | Välj metoder för eko, läckage och nivåer. Kontrollera licens för både kod och modellvikter (gratis, kommersiellt bruk, får spridas vidare). Bygg ett testflöde och prova det på fritt licensierat tal. |
| D-002 | Hög | Pågår 2026-12-20, väntar på lyssning | Ljudtest på riktigt material enligt docs/plan.md. |
| B-029 | Hög | Öppen, görs med F-032 | När mickarna hör båda rösterna nästan lika starkt (ep 6) blandas båda in 77 % av taltiden (5–23 % i ep 1–5), och röst 2 känns inte igen så nivåerna blir fel (mic 1 får cirka 7 dB mer). Åtgärd: känn igen sådana inspelningar automatiskt, linjera kanalerna per röst innan de läggs ihop och jämna nivån på den sammanlagda signalen. Användaren hörde ingen tydlig skillnad på ekot med linjering (D, E), så åtgärden löser inte ekot, men F-032 behöver den. Ep 1–5 ska låta oförändrat. |
| F-032 | Hög | Öppen | Bygg in version F från D-031: inspelningar där mickarna hör båda rösterna (som ep 6) får kanalerna linjerade och en extra ekomodell (sala75, cirka 2 MB) i webbläsaren, automatiskt. Ep 1–5 ska ge samma ljud som idag, och deras sparade bearbetning ska fortsätta gälla. Appen visar att den har känt igen inspelningen. Recept: docs/plan.md. Användaren 2026-12-25: F och L bäst av F, K, M och L. 2026-12-26: NVIDIA RE-USE bättre än F och L, särskilt på den manliga rösten. Användaren frågar om den kan användas för alla avsnitt; provad på ep 1, 3 och 5, klippen väntar på lyssning. |
| F-030 | Medel | Agentens förslag | Varna när en inspelning öppnas om mickarna inte verkar sitta på varsin person, så att det kan rättas till nästa gång. |
| D-003 | Hög | Klar 2026-12-21 | Plattform: webbapp eller Mac-app. Rekommendation: webbapp, om D-002 visar att lättare metoder räcker. Utseende beslutat: eget, med standardfixarna från WEB.md. |

## Parkerat

- F-023 – Linjera mickarna i tid innan de blandas i det bearbetade ljudet. Parkerad av användaren 2026-12-25. Byggt men avstängt (`align: true` i ljudinställningarna): mätningen hittade ingen tydlig kamfiltrering i det bearbetade ljudet (andra micken ligger cirka 18 dB lägre), och linjeringen ändrade ljudet med 19 %. Användaren kände inte till jämförelseklippen från 2026-12-21; de finns inte kvar. Tas upp igen om det bearbetade ljudet låter metalliskt.
- F-011 – Klippning via text, borttagning av utfyllnadsord och automatiska pauser
- F-012 – Intro, outro och musik
- F-017 – Separata spår i ljudvågen, ett per mick. Valt bort till förmån för en gemensam ljudvåg med färg per röst (2026-12-21).
- F-016 – Klädprassel, munljud, andning och brum. Inte hört i avsnitten än (2026-12-21). Tas upp om det dyker upp, med exempel att testa på.
- F-015 – Plugin till DaVinci Resolve (VST3/AU) för klipp. Kräver att ljudmotorn hålls separat från appens gränssnitt. Bearbetningen behöver se hela klippet i förväg, så plugin-varianten blir troligen analysera, sedan cachea eller bouncea i Resolve.

## Done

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
