# BACKLOG

Prefix: B- (bugg), F- (funktion), D- (planering/design). En gemensam nummerserie.
Bakgrund och ljudkrav: [docs/plan.md](docs/plan.md)

## Proposed runs

Prioriterat för: ljudet först, eftersom det avgör om appen är värd att bygga

- **A** – stark modell, hög nivå – Förbered ljudtestet
  - D-001 – Välj ut gratis metoder och kontrollera licenserna, så att provklippet kan testas direkt
- **B** – stark modell, hög nivå – Ljudtest – bygger på A – väntar på lyssning
  - D-002 – Före/efter-varianter som användaren lyssnar på och väljer mellan
- **C** – standardmodell, hög nivå – Grundappen – bygger på B
  - D-003, F-004, F-005, F-006, F-013, F-014 – Öppna fil, se ljudvågen, klippa, tystnad i slutet, förval och exportera
  - Fråga: Webbapp eller Mac-app? Rekommendation: webbapp, inget att installera och ljudet stannar på datorn.
- **D** – stark modell, hög nivå – Studioljud i appen – bygger på B och C
  - F-007, F-008 – Ljudbearbetning med en knapp, reglage som hörs direkt och markerade osäkra ställen
- **E** – standardmodell, medelnivå – Spara och släppa – bygger på D
  - F-009, F-010 – Fortsätta på ett avsnitt senare, och göra projektet redo som öppen källkod

## Open

| ID | Prioritet | Status | Beskrivning |
|---|---|---|---|
| D-001 | Hög | Pågår 2026-12-20, claude/sound-test | Välj metoder för eko, läckage och nivåer. Kontrollera licens för både kod och modellvikter (gratis, kommersiellt bruk, får spridas vidare). Bygg ett testflöde och prova det på fritt licensierat tal. |
| D-002 | Hög | Pågår 2026-12-20, väntar på lyssning | Ljudtest på riktigt material enligt docs/plan.md. |
| D-003 | Hög | Beslutat 2026-12-21: webbapp (webbtest 2,3 min per avsnitt på användarens Mac) | Plattform: webbapp eller Mac-app. Rekommendation: webbapp, om D-002 visar att lättare metoder räcker. Utseende beslutat: eget, med standardfixarna från WEB.md. |
| F-004 | Hög | Pågår 2026-12-21, main | Öppna m4a, wav och mp3, visa ljudvågen per kanal och spela upp. Byggs så att fler än två kanaler kan läggas till. |
| F-005 | Hög | Pågår 2026-12-21, main | Klippa början, slut och partier inuti, med mjuka övergångar och ångra. |
| F-006 | Hög | Pågår 2026-12-21, main | Export, med mono mp3 96 kbps som förval. |
| F-007 | Hög | Öppen | Studioljud: bearbetningskedjan i docs/plan.md, körs en gång och sparas. |
| F-008 | Hög | Öppen | Före/efter med samma ljudstyrka, få reglage som slår igenom direkt, markerade osäkra ställen som kan justeras var för sig. Lokala justeringar (förslag 2026-12-21): på ett markerat ställe eller en egen markering väljs t.ex. mer/mindre lyft, mindre ekoborttagning eller mer original. De gäller bara den biten, hörs direkt, syns som ett band i ljudvågen och kan tas bort. |
| F-009 | Medel | Öppen | Spara arbetet och fortsätt senare, samt återanvända inställningar. Varna för inspelningsproblem. Projektlista på startsidan (skiss 2026-12-21): flera projekt med status, öppna, byt namn, ladda ner säkerhetskopia, ta bort. Sparas i webbläsaren (originalfil och redigeringar). Den tunga bearbetningen kan behöva köras om när ett projekt öppnas. |
| F-010 | Medel | Öppen | Öppen källkod: välj licens, README, licenslista för allt som ingår, CodeQL. |
| F-013 | Medel | Pågår 2026-12-21, main | Tystnad i slutet: appen hittar var tal och eventuell musik slutar, tonar ut och lägger ett valt antal sekunder tystnad. Sekunderna sparas som förval. Skräpljud efteråt (skrap på bord, andra ljud i rummet) räknas inte som innehåll och tas bort. Slutpunkten visas i ljudvågen och kan flyttas. Väntar på svar: antal sekunder (rekommendation 2) och helt tyst eller svagt rumsljud (rekommendation helt tyst efter uttoning). |
| F-014 | Medel | Pågår 2026-12-21, main | Förval: färdiga och egna. Färdiga (förslag): Tal (mono mp3 96 kbps, -19 LUFS), Tal och musik (stereo mp3 192 kbps, -16 LUFS), Video (stereo, 48 kHz, -14 LUFS), Original för vidare arbete (wav utan volymanpassning). Ett förval styr även tystnad i slutet (F-013) och om musik ska skyddas. Egna förval sparas från de aktuella inställningarna och kan tas bort, med Ångra. |

## Parkerat

- F-011 – Klippning via text, borttagning av utfyllnadsord och automatiska pauser
- F-012 – Intro, outro och musik
- F-017 – Separata spår i ljudvågen, ett per mick. Valt bort till förmån för en gemensam ljudvåg med färg per röst (2026-12-21).
- F-016 – Klädprassel, munljud, andning och brum. Inte hört i avsnitten än (2026-12-21). Tas upp om det dyker upp, med exempel att testa på.
- F-015 – Plugin till DaVinci Resolve (VST3/AU) för klipp. Kräver att ljudmotorn hålls separat från appens gränssnitt. Bearbetningen behöver se hela klippet i förväg, så plugin-varianten blir troligen analysera, sedan cachea eller bouncea i Resolve.

## Done

- 2026-12-20: Repot uppsatt med plan, backlog och projektregler.
