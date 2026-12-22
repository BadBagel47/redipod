# BACKLOG

Prefix: B- (bugg), F- (funktion), D- (planering/design). En gemensam nummerserie.
Bakgrund och ljudkrav: [docs/plan.md](docs/plan.md)

## Proposed runs

Prioriterat för: synliga fel först, sedan det som sparar mest väntan.

- **A** – standardmodell, medel – Förvalskorten i Export
  - B-019 – Korten får sin fulla höjd och raden bryts mellan värdena, inte mitt i
- **B** – stark modell, hög – Spara bearbetningen – väntar på svar
  - F-020 – Spara resultatet medan det blir klart, återuppta där det slutade, visa procent i projektlistan och ett sätt att frigöra utrymmet per projekt
  - Fråga: Får sparad bearbetning ta ungefär 1,4 GB per timme ljud i webbläsaren? Rekommendation: ja, med ett val per projekt för att frigöra utrymmet (då bearbetas det om nästa gång).

## Open

| ID | Prioritet | Status | Beskrivning |
|---|---|---|---|
| D-001 | Hög | Pågår 2026-12-20, claude/sound-test | Välj metoder för eko, läckage och nivåer. Kontrollera licens för både kod och modellvikter (gratis, kommersiellt bruk, får spridas vidare). Bygg ett testflöde och prova det på fritt licensierat tal. |
| D-002 | Hög | Pågår 2026-12-20, väntar på lyssning | Ljudtest på riktigt material enligt docs/plan.md. |
| B-019 | Medel | Pågår 2026-12-22, claude/fervent-maxwell-fh84lo | Förvalskorten i Export-fönstret trycks ihop så att andra raden klipps (Speech + music, Work file), och raden bryts så att ett värde hamnar ensamt. Skärmdump från användaren 2026-12-21. |
| F-020 | Medel | Pågår 2026-12-22, claude/fervent-maxwell-fh84lo | Spara den tunga bearbetningen så att ett projekt inte bearbetas om varje gång det öppnas, och så att en avbruten bearbetning kan återupptas. Visa hur många procent som är klart i projektlistan. Kostar diskutrymme i webbläsaren (ungefär 1,4 GB per timme ljud). Önskat av användaren 2026-12-21. |
| B-021 | Låg | Pågår 2026-12-22, claude/fervent-maxwell-fh84lo | Med testets genererade ljud landar MP3-exporten på −19,6 LUFS i stället för −19 (mätt med ffmpeg, 2026-12-21). Kontrollera om det gäller riktiga avsnitt också. |
| F-024 | Medel | Öppen | Dra i kanterna på översiktsremsan under ljudvågen för att zooma tidslinjen. Önskat av användaren 2026-12-22. |
| F-023 | Låg | Väntar på lyssning | Linjera mickarna i tid innan de blandas i det bearbetade ljudet. Byggt men avstängt: mätningen hittade ingen tydlig kamfiltrering i det bearbetade ljudet (andra micken ligger cirka 18 dB lägre), och linjeringen ändrade ljudet med 19 %. Användaren jämför tre 90-sekundersklipp (2026-12-21). Slås på med `align: true` i ljudinställningarna. |
| D-003 | Hög | Klar 2026-12-21 | Plattform: webbapp eller Mac-app. Rekommendation: webbapp, om D-002 visar att lättare metoder räcker. Utseende beslutat: eget, med standardfixarna från WEB.md. |

## Parkerat

- F-011 – Klippning via text, borttagning av utfyllnadsord och automatiska pauser
- F-012 – Intro, outro och musik
- F-017 – Separata spår i ljudvågen, ett per mick. Valt bort till förmån för en gemensam ljudvåg med färg per röst (2026-12-21).
- F-016 – Klädprassel, munljud, andning och brum. Inte hört i avsnitten än (2026-12-21). Tas upp om det dyker upp, med exempel att testa på.
- F-015 – Plugin till DaVinci Resolve (VST3/AU) för klipp. Kräver att ljudmotorn hålls separat från appens gränssnitt. Bearbetningen behöver se hela klippet i förväg, så plugin-varianten blir troligen analysera, sedan cachea eller bouncea i Resolve.

## Done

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
