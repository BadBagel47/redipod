# BACKLOG

Prefix: B- (bugg), F- (funktion), D- (planering/design). En gemensam nummerserie.
Bakgrund och ljudkrav: [docs/plan.md](docs/plan.md)

## Proposed runs

Prioriterat för: det som görs i varje avsnitt först.

- **A** – stark modell, medel – Början, slut och tystnad i tidslinjen
  - F-034 – Knapparna Find start och Find end
  - F-035 – Tystnaden i slutet syns, hörs och dras i tidslinjen
  - F-030 – Varning när mickarna inte verkar sitta på varsin person
- **B** – stark modell, medel – Pauser och störningar – bygger på A
  - F-036 – Lägg in tystnad var som helst
  - F-038 – Korta långa pauser på en gång
  - F-039 – Tysta ett ställe
- **C** – stark modell, medel – Hitta hostningar – bygger på B
  - F-040 – Hostningar i To check, med val att klippa bort eller tysta
- **D** – stark modell, hög – Flytta sektioner – bygger på B
  - F-037 – Markera, välj Move och peka ut den nya platsen
- **E** – stark modell, medel – Snabbare bearbetning med samma ljud
  - F-033 – Grafikdelen får arbeta utan pauser, mindre dubbelarbete i skarvarna och 16-bitars beräkning om ljudet blir lika

## Open

| ID | Prioritet | Status | Beskrivning |
|---|---|---|---|
| D-001 | Hög | Pågår 2026-12-20, claude/sound-test | Välj metoder för eko, läckage och nivåer. Kontrollera licens för både kod och modellvikter (gratis, kommersiellt bruk, får spridas vidare). Bygg ett testflöde och prova det på fritt licensierat tal. |
| D-002 | Hög | Pågår 2026-12-20, väntar på lyssning | Ljudtest på riktigt material enligt docs/plan.md. |
| F-033 | Medel | Öppen | Snabba upp steg 2 (NVIDIA-modellen) utan att offra kvalitet (användaren 2026-12-26; hela ep 6 tog cirka 15 min). Mätt i molnmiljön per del om 25,6 s: cirka 5 s arbete utanför grafikdelen (STFT, omsampling, diskant, taldetektering), då grafikdelen står still, och modellen kör 32 s ljud på grund av överlapp. Åtgärder i ordning: (1) låt grafikdelen arbeta medan processorn förbereder och avslutar andra delar, ger identiskt ljud; (2) mindre dubbelarbete i skarvarna; (3) 16-bitars beräkning på grafikdelen, bara om ljudet går att visa vara lika. Inte aktuellt: mindre modell eller hoppa över delar av ljudet. |
| F-034 | Medel | Pågår 2026-12-26, claude/clever-galileo-9fbtze | Knappar som hittar början och slutet (användaren 2026-12-26: inget måste, men gärna en knapp man trycker på, även för slutet i stället för automatiskt som idag). Find start: letar efter tystnaden mellan snacket i början och podden, flyttar starten dit och spelar upp några sekunder; ett tryck till går till nästa kandidat. Find end: som dagens automatik (F-013) men på knapp. Ångra som vanligt. Uppmätta pauser i utdragen, sluttid: ep 6 0:12, ep 5 0:09, ep 4 0:23, ep 3 0:28, ep 2 0:30, ep 1 0:22 eller 0:30. |
| F-035 | Hög | Pågår 2026-12-26, claude/clever-galileo-9fbtze | Tystnaden i slutet syns och hörs i tidslinjen före export, med uttoningen (användaren 2026-12-26). Längden dras i tidslinjen och sparas med projektet; exporten använder samma. Längden räknas från där ljudet tystnar, så befintlig tystnad före slutpunkten räknas in och det läggs bara till det som fattas (användarens fråga 2026-12-26; idag läggs alltid hela längden till efter slutpunkten). |
| F-036 | Medel | Pågår 2026-12-26, claude/clever-galileo-9fbtze | Lägg in tystnad var som helst (användaren 2026-12-26). Ett block i tidslinjen vars längd går att dra. |
| F-037 | Medel | Öppen, bygger på F-036 | Flytta sektioner (användaren 2026-12-26). Tidslinjen följer idag inspelningens egen tid och måste göras om till en lista av bitar i valfri ordning. Förslag: markera, Move, peka ut den nya platsen. Varje flytt ligger i listan Edits och kan läggas tillbaka för sig, utan att senare ändringar försvinner, även efter att projektet stängts (användarens fråga 2026-12-26). Klipp och justeringar inuti sektionen följer med. |
| F-038 | Medel | Pågår 2026-12-26, claude/clever-galileo-9fbtze | Korta långa pauser: visa alla pauser över ett valt antal sekunder och korta dem på en gång, med Ångra. |
| F-039 | Medel | Pågår 2026-12-26, claude/clever-galileo-9fbtze | Tysta ett ställe utan att ändra längden, för hostning och stötar. |
| F-040 | Medel | Öppen, bygger på F-039 | Hitta hostningar (användaren 2026-12-26) och visa dem i To check, med val att klippa bort eller tysta. Provat med YAMNet (Google, Apache-2.0, 16 MB som ONNX eller 4 MB som TFLite, cirka 1 s per minut ljud): en tydlig träff i de sex utdragen, ep 4 vid 0:46 (0,68), övriga under 0,2. Ligger hostningen ovanpå tal kan den bara sänkas, inte tas bort rent. |
| F-030 | Medel | Pågår 2026-12-26, claude/clever-galileo-9fbtze | Varna när en inspelning öppnas om mickarna inte verkar sitta på varsin person, så att det kan rättas till nästa gång. |
| D-003 | Hög | Klar 2026-12-21 | Plattform: webbapp eller Mac-app. Rekommendation: webbapp, om D-002 visar att lättare metoder räcker. Utseende beslutat: eget, med standardfixarna från WEB.md. |

## Parkerat

- F-023 – Linjera mickarna i tid innan de blandas i det bearbetade ljudet. Parkerad av användaren 2026-12-25. Byggt men avstängt (`align: true` i ljudinställningarna): mätningen hittade ingen tydlig kamfiltrering i det bearbetade ljudet (andra micken ligger cirka 18 dB lägre), och linjeringen ändrade ljudet med 19 %. Användaren kände inte till jämförelseklippen från 2026-12-21; de finns inte kvar. Tas upp igen om det bearbetade ljudet låter metalliskt.
- F-011 – Klippning via text, borttagning av utfyllnadsord och automatiska pauser
- F-012 – Intro, outro och musik
- F-017 – Separata spår i ljudvågen, ett per mick. Valt bort till förmån för en gemensam ljudvåg med färg per röst (2026-12-21).
- F-016 – Klädprassel, munljud, andning och brum. Inte hört i avsnitten än (2026-12-21). Tas upp om det dyker upp, med exempel att testa på.
- F-015 – Plugin till DaVinci Resolve (VST3/AU) för klipp. Kräver att ljudmotorn hålls separat från appens gränssnitt. Bearbetningen behöver se hela klippet i förväg, så plugin-varianten blir troligen analysera, sedan cachea eller bouncea i Resolve.

## Done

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
