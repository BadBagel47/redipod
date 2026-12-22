# BACKLOG

Prefix: B- (bugg), F- (funktion), D- (planering/design). En gemensam nummerserie.
Bakgrund och ljudkrav: [docs/plan.md](docs/plan.md)

## Proposed runs

Prioriterat för: det användaren bad om senast.

- **A** – stark modell, hög – Färre ställen i To check – väntar på svar
  - F-025 – Bara tydliga fall tas med och inget tak (användarens beslut 2026-12-22), plus ett val för känslighet
  - Fråga: Vilka sorter var oftast onödiga (Quiet, Loud, Bang, Laugh)? Valfri; utan svar görs gränserna hårdare för alla sorter.
  - Fråga: Ska känsligheten gå att välja? Rekommendation: ja, Fewer som standard och More för den som vill gå igenom mer.

## Open

| ID | Prioritet | Status | Beskrivning |
|---|---|---|---|
| D-001 | Hög | Pågår 2026-12-20, claude/sound-test | Välj metoder för eko, läckage och nivåer. Kontrollera licens för både kod och modellvikter (gratis, kommersiellt bruk, får spridas vidare). Bygg ett testflöde och prova det på fritt licensierat tal. |
| D-002 | Hög | Pågår 2026-12-20, väntar på lyssning | Ljudtest på riktigt material enligt docs/plan.md. |
| F-025 | Medel | Pågår 2026-12-22, claude/fervent-maxwell-fh84lo | To check-listan är för känslig (användaren 2026-12-22, 19 ställen i avsnitt 1). Idag tas alltid de största fallen av varje sort upp till ett tak (8 Quiet, 6 Laugh, 6 Loud, 6 Bang), även när inget är allvarligt. Förslag: hårdare gränser så att bara tydliga fall tas med, inget fast antal, och ett val för känslighet (Fewer/More). |
| F-023 | Låg | Väntar på lyssning | Linjera mickarna i tid innan de blandas i det bearbetade ljudet. Byggt men avstängt: mätningen hittade ingen tydlig kamfiltrering i det bearbetade ljudet (andra micken ligger cirka 18 dB lägre), och linjeringen ändrade ljudet med 19 %. Användaren jämför tre 90-sekundersklipp (2026-12-21). Slås på med `align: true` i ljudinställningarna. |
| D-003 | Hög | Klar 2026-12-21 | Plattform: webbapp eller Mac-app. Rekommendation: webbapp, om D-002 visar att lättare metoder räcker. Utseende beslutat: eget, med standardfixarna från WEB.md. |

## Parkerat

- F-011 – Klippning via text, borttagning av utfyllnadsord och automatiska pauser
- F-012 – Intro, outro och musik
- F-017 – Separata spår i ljudvågen, ett per mick. Valt bort till förmån för en gemensam ljudvåg med färg per röst (2026-12-21).
- F-016 – Klädprassel, munljud, andning och brum. Inte hört i avsnitten än (2026-12-21). Tas upp om det dyker upp, med exempel att testa på.
- F-015 – Plugin till DaVinci Resolve (VST3/AU) för klipp. Kräver att ljudmotorn hålls separat från appens gränssnitt. Bearbetningen behöver se hela klippet i förväg, så plugin-varianten blir troligen analysera, sedan cachea eller bouncea i Resolve.

## Done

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
