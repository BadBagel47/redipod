# Plan

Sammanfattning av planeringen med användaren 2026-12-20. Det som är märkt *förslag* är agentens och kan ändras efter ljudtestet.

## Förutsättningar

- Avsnitten är cirka 30 minuter.
- Källfilen är m4a i stereo med en mick per kanal. Båda rösterna hörs alltid i båda mickarna, olika mycket från gång till gång.
- Två personer, i samma rum hittills. Rummet kan variera framöver och en gäst kan förekomma.
- Mickarna är enligt uppgift från Røde och fästa på kläderna. Modell och inställningar är okända. Andra än användaren spelar in.
- Användaren är inte ljudkunnig och läser inte kod. Appen ska göra rätt från början och bara fråga om det den är osäker på.

## Problem att lösa

1. Rumseko.
2. Ojämna nivåer.
3. Svagt tal klipps bort helt i Adobe Podcast.
4. Starka partier (t.ex. skratt) dämpas så att det låter konstigt.
5. Varje justering kräver ny export av allt, med många testvändor.
6. Början och slutet behöver klippas, ibland även partier inuti.

## Ljudkrav

- Svagt tal försvinner aldrig. Ingen hård tystning: micken där ingen pratar sänks bara försiktigt, och lite av originalet kan ligga kvar i botten.
- När det är oklart om något är svagt tal eller läckage lämnas hellre lite eko kvar än att tal klipps bort.
- Starka partier sänks mjukt, utan pumpning. Skratt får vara starkare än tal.
- En röst påverkar inte nivån på den andra.
- Rösterna ska låta som sig själva. Metoder som filtrerar går före metoder som återskapar rösten.

## Bearbetningskedja (förslag)

1. Dela upp kanalerna och analysera hela avsnittet, per person.
2. Höj svaga partier före ekoborttagningen.
3. Minska eko och brus per kanal, skonsammare vid skratt och rop.
4. Jämför kanalerna och sänk läckaget försiktigt.
5. Jämna nivåerna långsamt, per person, med framförhållning.
6. Lätt tonbalans och lätt begränsning av de högsta topparna.
7. Mixa till mono och lägg slutvolymen på vanlig poddnivå.

## Användning (förslag)

- Dra in filen, klipp, tryck på en knapp, lyssna, exportera.
- Få reglage: ekoborttagning, balans mellan rösterna och hur mycket original som ligger kvar.
- Före/efter spelas lika starkt, annars låter det starkare bättre även när det inte är det.
- Osäkra ställen (tal som kan ha försvunnit, starka partier) markeras i ljudvågen och kan justeras var för sig.
- Den tunga bearbetningen körs en gång per avsnitt och sparas. Klipp och reglage slår igenom direkt vid lyssning.
- Originalet ändras aldrig. Allt går att ångra och ett avsnitt går att fortsätta på senare.
- Klipp tonas så att det inte knäpper.
- Varning om inspelningsproblem, t.ex. en för svag mick eller överstyrning.

## Plattform (öppen, D-003)

- Användaren undviker helst lokal installation på sin Mac och kodar i molnet.
- Webbapp som bearbetar ljudet i webbläsaren: inget att installera, ingen kostnad och ljudet lämnar inte datorn. Begränsar vilka modeller som går att köra och hur snabbt det går.
- Mac-app: kan köra tyngre modeller, men kräver installation.
- Rekommendation: webbapp, om ljudtestet visar att de lättare metoderna räcker.

## Risker

- DeepFilterNet är en lätt kandidat som går att köra i webbläsare, men forskning pekar på en inbyggd begränsning i just ekoborttagning: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11820353/
- Läckage är svårast att skilja från svagt tal när båda pratar samtidigt.
- Överstyrning i originalet kan mildras men inte återställas helt.
- Vissa Røde-mickar har automatisk nivåjustering som kan ha orsakat dämpningar redan i inspelningen.
- Svenska röster måste testas. Modeller är ofta tränade mest på andra språk.
- Inget löfte om att nå Adobes nivå på ekoborttagning.

## Ljudtest (D-002)

- Material: 1–2 minuter original i stereo med svagt tal, gärna ett skratt och ett ställe där båda pratar samtidigt. Gärna samma parti från Adobe Podcast som jämförelse.
- Kontrollera först vad som är skadat redan i originalet.
- Gör ett par varianter, lika starka, som användaren bedömer genom att lyssna.
- Gratisversionerna av Adobe Podcast och Auphonic används bara som jämförelse.
- Godkänt när svagt tal finns kvar, starka partier inte pumpar, ekot har minskat hörbart och rösterna låter naturliga.

## Frågor till dem som spelar in

- Vilken modell är mickarna?
- Är automatisk nivåjustering (GainAssist) eller brusreducering påslagen?
- Går det att få wav, eller mickarnas egen inspelning om de har en?

## Inspelningstips

Rum med textilier i stället för kala väggar, och mickarna högt på bröstet, ungefär en handsbredd under hakan.

## Senare idéer

Klippning via text, borttagning av utfyllnadsord och automatiska pauser. Ljudet måste sitta först.

## Mätresultat 2026-12-20

Två avsnitt, i stort sett lika varandra.

- Svagt inspelat (cirka -33 LUFS) men ingen digital överstyrning, toppar kring -10 dB. Brusgolvet är lågt.
- Den andra personens mick ligger bara cirka 5-8 dB lägre när en person pratar. Läckaget är alltså stort.
- Den ena pratar cirka tre fjärdedelar av tiden och är några dB starkare.
- Ljudet är dovt: lite energi över 2 kHz, särskilt i den ena micken.
- Fungerade i prototypen: gradvis val av mick utan hård tystning, långsam nivåkurva per person från hela avsnittet och lätt diskanthöjning. Skillnaden mellan provställena minskade från cirka 5 till knappt 2 dB.
- Jämnare nivåer lyfter även ekot, så nivå och ekoborttagning måste ställas in tillsammans.
- Vid den starkaste ekoborttagningen försvann 1,5 % av talet på ett av sex ställen enligt taldetekteringen, annars högst 0,5 %.

### Användarens bedömning och omgång 2

- Användaren vill ha minimalt eko, men den starkaste varianten i omgång 1 skadade rösterna tydligt. Den metoden går inte vidare.
- Omgång 2: DeepFilterNet (MIT/Apache-2.0) ensam, och samma med sänkt ljud mellan orden och mer dämpad oanvänd mick.
- Den senare ger ungefär lika tysta pauser som den starka varianten utan att ändra röstens klang i mätningen. Högst 0,7 % av talet tappades enligt taldetekteringen. Väntar på lyssning.

### Bedömning av omgång 2 och omgång 3

- Användaren: rösterna känns bra i versionen med AI och torrare pauser. Ekot får gärna minska mer, men inte så att rösterna förstörs. Skrattet var sämst, men bättre än i användarens egna försök.
- Orsak till skrattet: DeepFilterNet tolkade delar av det som brus och tog bort nästan allt ljud i korta ögonblick.
- Åtgärd i omgång 3: där AI:n tar bort mycket av ett starkt ljud läggs ljudet före AI-steget tillbaka, och båda mickarna hålls mer öppna. Det ger appen en inbyggd kontroll för samma fel på andra ställen.
- Två nivåer av ytterligare ekominskning under talet väntar på lyssning. Den starkare tappar upp till 1,8 % av talet på ett ställe enligt taldetekteringen.
- Längre filter i den klassiska ekoborttagningen gav nästan ingen förbättring.

## Plattformar och förval (kontrollerat 2026-12-20)

- Samma fil går normalt till alla poddappar via poddvärden, så ett förval per app behövs inte.
- Vanlig volym för poddar: -16 LUFS i stereo, -19 LUFS i mono (låter lika starkt), toppar under -1 dB.
- Apple rekommenderar för mp3 i 44,1/48 kHz: mono 96-128 kbps, stereo 128-256 kbps. https://podcasters.apple.com/support/audio-requirements
- Spotify anger -14 LUFS för musik och justerar volymen vid uppspelning. Ingen motsvarande officiell sida för poddar hittades.
- YouTube rekommenderar stereo i 48 kHz för video. https://support.google.com/youtube/answer/1722171
- Musik kräver egen behandling: ekoborttagning och AI-steg för tal kan ta bort musik som brus. Förvalet för musik måste därför hitta och skydda musikpartier.
- Stereo betyder att musiken är i stereo. Rösterna ligger i mitten, inte en i varje öra.

### Bedömning av omgång 3 och helt avsnitt

- Användaren väljer Mindre eko. Ännu mindre eko upplevdes som skarpare. Mätningen visar inte högre volym, men något mindre bas (0,4 dB) och mörkare pauser.
- Skrattet låter bra men har mer eko. Användaren föredrar eko framför konstig röst. Ett mellanläge med mild ekodämpning i skratt används nu. Starkare dämpning gav hack.
- Helt avsnitt (cirka 31 minuter) kört med valda inställningar. Cirka 1,1 % av talet bedöms försvagat av taldetekteringen, längsta sammanhängande luckor cirka 0,3 s vid 11:40, 16:08 och 21:54. Väntar på lyssning.
- Prototypen tar cirka 25 minuter och 4 GB minne per avsnitt. En webbversion behöver därför en snålare ekoborttagning. Det måste provas i webbläsare innan appen byggs (D-003).

### S- och f-ljud

- Användaren: s- och f-ljud har lägre kvalitet i hela avsnittet, främst i den ljusare rösten (mick 1).
- Orsak: prototypens egen ekodämpning sänkte diskanten (oftast 1-2 dB, ibland 4 dB eller mer). DeepFilterNet påverkade s-ljuden knappt. Dessutom kunde nivå- och mickvalet sänka s-ljud som om de vore pauser.
- Åtgärd i ljudtest 4: s- och f-ljud känns igen och skyddas, diskanten dämpas högst ett par dB och mick 1 får lite mer diskant. Ekomåttet är oförändrat. Väntar på lyssning.
- mp3 i 96 kbps ger mätbart mer fel i den högsta diskanten än 128 kbps. Båda jämförs i testet.
- Ljudtest 5 (0:41-0:51): grötiga s-ljud sitter främst i källan (komprimerad m4a, cirka 130 kbps AAC i stereo), och diskantlyftet förstärker det. Användaren hörde ingen skillnad mellan tre diskantnivåer. Valt: mjukare diskant (hylla -3,5 dB från 6 kHz efter övrig bearbetning). Wav från inspelningen vore den verkliga lösningen.
- Helt avsnitt 1 kört igen med klarare s-ljud och mjukare diskant (v2). Talförlust enligt taldetekteringen oförändrad, cirka 1,2 %.
- Avsnitt 1-5 är redan publicerade och används bara som jämförelse. Appen är till för framtida avsnitt.
- Början av avsnitten ska klippas bort (en paus före själva starten). Den hittades inte automatiskt i avsnitt 1: tal finns från 1 s med bara korta uppehåll (cirka 0:20 och 0:28). Klippningen görs därför för hand i appen (F-005).

## Webbtest (D-003), 2026-12-21

- Testsida som kör de tunga stegen i webbläsaren: avkodning, klassisk ekoborttagning (WPE) och DeepFilterNet3 via onnxruntime-web. Allt sker lokalt, och sidan fungerar även öppnad som fil.
- Agentens molnmiljö (2 långsamma kärnor, headless Chromium): avkodning av 31 min på 5 s, avkodat ljud cirka 720 MB i minnet. 30 s stereo: WPE 13 s, AI-modellen 2,4 s. Uppskattning för helt avsnitt: cirka 22 min på en kärna.
- AI-modellen är snabb i webbläsaren. WPE är flaskhalsen men delas upp på alla kärnor, och koden kan optimeras.
- Väntar på att användaren kör testet på sin Mac.
- Ej testat än: hela bearbetningskedjan i webbläsaren (DeepFilterNets förberedelse och efterbehandling, nivåer, mix, mp3-export) och strömmande avkodning för att spara minne.
- 2026-12-21, användarens Mac (9 kärnor, Brave i Claude-appen): avkodning av 34,6 min på 3,2 s, cirka 800 MB. Testet stoppades när sidan öppnades inuti Claude-appen, eftersom den inte tillåter arbetstrådar. Behöver köras som nedladdad fil.
- 2026-12-21, användarens Mac (10 kärnor, nedladdad fil i Brave): avkodning 34,6 min på 3,1 s, cirka 800 MB. En bit på 30 s: 12 s (WPE 10,4 s, AI-modellen 1,4 s). Åtta bitar samtidigt: 14 s. Uppskattning för hela avsnittet: 2,3 min. Slutsats: webbapp är genomförbar.

## Ljudkedjan i webbappen (F-007, F-008), 2026-12-21

Kedjan är den valda versionen från ljudtesterna (Mindre eko, klarare s-ljud, mjukare diskant), flyttad till JavaScript.

- **Tung del, en gång per inspelning** (`js/engine/chain.js`, i workers): WPE, DeepFilterNet3 (dämpning högst 24 dB), skrattskydd, s-ljudsskydd och mild efterklangsdämpning. Inspelningen delas i bitar om 25,6 s med 4 s överlapp åt varje håll och 0,5 s övertoning. Varje bit ger två versioner per mick: *z* (valda ljudet) och *zs* (milt, utan AI-steget). Taldetektering (Silero VAD) körs på båda mickarna och på resultatet.
- **Lätt del, medan man lyssnar** (`js/engine/mix.js`): blandar original, *zs* och *z* efter reglaget Echo reduction (0 % original, 50 % *zs*, 100 % *z*), nivåkurvor per röst, val av mick som håller i s-ljud, EQ per röst, lätt kompression, torra pauser, mjukare diskant. Renderar cirka 130 gånger snabbare än realtid, så uppspelningen renderas i bitar om 1 s strax före och ändringar hörs direkt.
- **Kontroll mot prototypen** (42 s med skrattet runt 6:00 i avsnitt 1): JavaScript-kedjan avviker 0,06 % från en Python-spegel av samma kod, som i sin tur avviker 1,2 % från prototypen. DeepFilterNet körs i fönster om 10 s (för att spara minne), vilket ger cirka 4 % skillnad mot att köra hela biten på en gång. Mixen avviker 1,2 % från prototypens slutljud och nivån högst 0,04 dB.
- **Minne**: inspelningen och de två versionerna sparas som 16-bitars ljud, cirka 1,1 GB för 31 min. Varje worker använder cirka 0,5 GB medan den arbetar. Antal workers: kärnor minus två, högst fem.
- **Mått i reglagen** mäts på ett urval av 12 bitar om 3 s: hur mycket rumsljudet i pauserna minskar (jämfört med Echo reduction 0 %), hur långt ifrån varandra rösterna hamnar (K-vägt), och ljudstyrkan för uppspelning. Före/efter spelas med samma ljudstyrka.
- **Att kontrollera** (`js/engine/flags.js`): Quiet = tal i inspelningen som taldetekteringen inte längre hittar efter bearbetningen, eller tal minst 10 dB under den vanliga talnivån i minst 0,6 s, Laugh = där skrattskyddet tog över tydligt i minst 0,8 s, Loud = tal minst 10 dB över omgivningen i minst 0,5 s, Bang = korta toppar minst 26 dB över omgivningen utanför tal. Högst 6–8 per sort. Sedan 2026-12-26 (B-050) är detta bara kandidater: Quiet, Loud och Laugh visas om de sticker ut i det färdiga ljudet (`js/engine/judge.js`), och taket per sort är borta (F-025).
- **Slutpunkt (F-013)**: sista stället där 5 av 6 taldetekteringsrutor har tal, plus 0,35 s, plus 0,6 s uttoning. Sätts bara om slutet inte är satt för hand, och kan ångras.
- **Musikskydd**: långa partier utan tal men med ljud (minst 2 s) lämnas obearbetade när skyddet är på (Advanced, eller förvalet Speech + music). Inte prövat på riktig musik.
- **Avvikelser från prototypen**: tystnadsgränsen för nivåkurvorna räknas relativt inspelningens talnivå i stället för fast −56 dB (samma värde på testavsnitten). Mickarnas nivåskillnad (1,5 dB) är fast och mätt på testavsnitten.
- **Helt avsnitt 1 i appen** (headless Chromium, 2 workers på agentens 2 långsamma kärnor): bearbetning 17,6 min, export 82 s. Exporten jämförd med ljudtestets v2-fil: korrelation 0,996–0,999 på fem ställen, nivåskillnad högst 0,07 dB, samma längd och ljudstyrka. Bara 0,34 % av talet tappas av AI-steget (mätt före mix och torra pauser). To check gav 19 ställen: 7 Quiet, 6 Loud, 6 Laugh.
- **Ljudstyrka vid export**: begränsaren sänkte ljudstyrkan till −19,6 LUFS (samma som v2-filen). Exporten mäter nu igen efter begränsaren och höjer en gång till, vilket ger −19,0 på avsnitt 1.
- **Mickarnas fördröjning (2026-12-21)**: varje röst når den andra micken 2,3–2,7 ms senare (GCC-PHAT, avsnitt 1). Det glider ±10 samplingar över tid när personerna rör sig. Blandas mickarna lika starkt blir det ett kamfilter med hack var ~400 Hz, som låter ihåligt eller metalliskt. Därför spelas Original i stereo. I det bearbetade ljudet ligger den andra micken cirka 18 dB lägre och cepstrum visade ingen tydlig kamtopp. Linjering per röst med en följd fördröjning (`js/engine/lags.js`) ändrade ljudet 19 % och gav en ny topp kring 1,5–2 ms, så den är avstängd tills ett lyssningstest avgör.

## Episod 6 jämförd med 1–5 (D-028), 2026-12-25

Originalutdrag på 4,5–6,4 minuter ur varje avsnitt, körda genom appen med standardinställningar.

| | Ep 1–5 | Ep 6 |
|---|---|---|
| Fördröjning mellan mickarna | 2,2–2,9 ms, byter tecken med vem som pratar | −0,54 ms för den ena rösten, cirka 0,06 ms för den andra |
| Nivåskillnad mellan mickarna i tal | oftast 4–11 dB | oftast under 3 dB |
| Fall efter ord, original 1–4 kHz, tid till −20 dB | 195–215 ms | 220–235 ms |
| Samma efter 100 ms, original (ep 1 mot ep 6) | −13 till −14,5 dB | −11 till −11,6 dB |
| Taltid med båda mickarna öppna (inom 6 dB) i mixen | 5–23 % | 77 % |
| Bas 60–150 Hz efter bearbetning, relativt 200 Hz–4 kHz | −9 till −11 dB | −17 dB |

- Tolkning: 0,54 ms motsvarar cirka 18 cm. Det passar en apparat med två mickar, eller två mickar bredvid varandra, inte en mick per person. Inte bekräftat av dem som spelade in.
- Appens val av mick och nivåkurvor bygger på att varje röst är starkare i sin egen mick. I ep 6 hittas därför nästan ingen röst 2, och mic 1 får cirka 7 dB mer förstärkning.
- Prototyp utanför repot, på z och zs: tidsskillnad per 100 ms ur korskorrelation (300–4000 Hz, fönster 0,4 s, utjämnad), två lägen (medianerna för varje röst), kanalerna linjeras per röst och viktas 55/45 respektive 40/60, sedan som en enda kanal genom mixen (version B). Version C lägger till ett extra efterklangssteg: samma metod som supGain, t60 0,5 s, beta 1,3 och golv −6 dB för z, 1,0 och −4 dB för zs, diskanten över 4–6 kHz högst −2,5 dB.
- Resultat i 1–4 kHz, tid till −20 dB: som idag 140 ms, B 155 ms, C 100 ms, ep 1 115 ms. Diskanten 8–14 kHz blir 3,5–4 dB lägre i B och C, nära ep 1. Tal som taldetekteringen tappar: 0,43 % idag, B 0,45 %, C 0,70 %.
- B ändrar alltså klangen men inte ekots längd; det gör bara C. Om rösterna låter naturliga i C måste avgöras genom lyssning.

### Lyssning på Episod 6, omgång 1 och omgång 2 (2026-12-25)

- Användaren: ingen direkt skillnad mellan B och C, Episod 1 är betydligt bättre. En ekoliknande effekt ligger kvar i bakgrunden. Rösterna låter inte robotlika, men bakgrunden gör det lite; det kan vara rumseko.
- Mått på hur ojämnt spektrum är i ekosvansarna (1–4 kHz, kurtosis, högre = mer uppbrutet): ep 1 original 5,3 och färdig 5,8. Ep 6 original 6,2, som idag 7,2, C 8,2. Pauserna i ep 6 blir dessutom mycket tysta (−57 dB under talet mot −45 i ep 1), så ekot hörs komma och gå med orden.
- Tolkning: mest rumseko från inspelningen, men AI-steget bryter upp det så att bakgrunden låter konstgjord. Mer av samma ekodämpning (C) gör det värre och ska inte användas.
- Omgång 2: D = linjerade kanaler utan AI-steget (zs), 6,5. E = zs med AI-stegets dämpning bara som jämna, breda band (halvoktav, utjämnat cirka 17 ms), högst 20 dB, 6,7 med pauser på −55 dB. Väntar på lyssning.
- Användaren efter omgång 2: det är rumseko, inte robotljud. A, D och E är väldigt lika, alla bättre än utan ekoreducering men betydligt sämre än ep 1. Tolkningen ovan om AI-steget stämde alltså inte med det som hörs. Justeringar av dagens kedja räcker inte för ep 6.

## Prov av starkare ekoborttagning (D-031), 2026-12-25

Provat på 16–50 s ur ep 6, utanför repot. Inget är tillagt i appen.

| Metod | Licens enligt källan | Resultat |
|---|---|---|
| FastEnhancer Students (tono9, sala75, mix90), cirka 2 MB, ONNX | MIT; läraren Apache-2.0; träningsdata inte redovisad | Snabb (cirka 3 gånger realtid på en långsam kärna). Tystar pauserna helt men ändrar talet lite |
| Inworld Voice Isolator v1, 256 MB | Apache-2.0; delvis inköpt träningsdata | Tar bort mindre eko än dagens kedja, cirka 8 gånger långsammare än realtid här |
| MossFormer2_SE_48K, 227 MB, ONNX | Apache-2.0 | Nästan ingen effekt på ekot |
| WPE med 30–40 steg och ändrad viktning | egen kod | Ingen tydlig förbättring mot 12 steg |
| vibr (generativ), 144 miljoner parametrar plus WavLM-large med 315 miljoner | Apache-2.0 enligt källan; WavLM CC BY-SA 3.0 enligt modellkortets länk | Se nedan |

- Version F: linjerade kanaler (zs), sala75 och 10 % av zs kvar. Mäter ungefär som idag.
- Version G: F plus extra dämpning av sen efterklang i cirka 150–2500 Hz (t60 0,8 s, beta 1,8, golv −12 dB). Djupare dalar mellan stavelserna, men tappar mer tal.
- Tal som taldetekteringen tappar på samma 50 s: idag 0,16 %, F 0,79 %, G 1,42 %.
- Mätvärdena för efterklang varierar mycket mellan korta utdrag, så lyssning avgör.
- vibr kördes 2026-12-25 på 16 s efter användarens godkännande. Basen kommer tillbaka (60–150 Hz från −22 till −15 dB, ep 1 cirka −10), dalarna mellan stavelserna blir något djupare än i dag, och talförlusten är 0,25–0,5 % mot 0,5 % i dag. Efterklangen efter ord mäter inte bättre. Rösten återskapas (6 dB avvikelse i starkt tal mot 2,7 i dag), så klangen kan ändras.
- Hastighet cirka 1,2 minuter per minut ljud i molnmiljön (4 kärnor, utan webbläsare). Modellerna blir cirka 0,9 GB i halv precision och är inte provade i webbläsare. Klipp: A, vibr på linjerat original, vibr efter WPE, ep 1.

### Lyssning på F och G, och mellanstegen H och I (2026-12-25)

- Användaren: F och G är mycket bättre än allt som hörts i ep 6 tidigare, och inget låter som robotar. F har lite mer rumsljud och behagligare röster. G har mindre eko, men rösterna låter som att de stryps snabbt för att ekot ska försvinna. Ett mellansteg är värt att prova.
- F i detalj: zs-kanalerna linjerade per röst (se version B under D-028), genom sala75 (melser/fastenhancer-students-onnx, sha256 043dc8e21cfeb628b98477514e0b51d46536a5dcbab847ab3dbcd9639bc83320, 48 kHz mono, block om 320 samplingar, 704 samplingars fördröjning, ingången normaliserad till topp 0,7), 90 % modell och 10 % zs, sedan mixen som en kanal.
- G i detalj: F gånger en dämpning räknad på F (STFT 2048/512, sen efterklang från 4 ramar, t60 0,8 s, beta 1,8, golv −12 dB, utjämnad 1,5 band och 1 ram), full mellan 220 och 1800 Hz, noll under 120 och över 3000 Hz.
- H: samma dämpning som G men halverad i dB. I: beta 1,6 och golv −9 dB, där dämpningen släpper direkt men går in långsamt (tidskonstant 90 ms), för att rösterna inte ska strypas.
- Dämpning i tal 250–1200 Hz: H −3,7 dB, I −4,2 dB, G −7,5 dB. Snabbaste stängning per ram: H −1,5 dB, I −0,7 dB, G −3,0 dB. Tappat tal: idag 0,16 %, F 0,79 %, H och I 1,11 %, G 1,42 %.
- Användaren om vibr: dämpar ekot bra och ger ett bra studioljud, men blir lite robotaktigt och hackigt, framför allt i den manliga rösten. Vibr går därför inte vidare.
- Klang: färdiga ep 1–5 skiljer sig bara 0,2–2 dB från varandra i långtidsspektrum. Ep 6 (version I) har cirka 8 dB mindre bas runt 100 Hz och 4–6 dB mer diskant över 6 kHz. Version J = I plus automatisk klangjustering mot medelvärdet av ep 1–5: 70 % av skillnaden, högst +6 och −4 dB, ingen höjning under cirka 70 Hz, utjämnad över cirka en halv oktav. Väntar på lyssning.
- Användaren om F, I och J: svårt att höra någon stor skillnad, inget låter som att rösterna stryps. Vald version: F, eftersom den är enklast och tappar minst tal av dem (0,79 % mot 1,11 % för I). Det extra ekosteget (I) och klangjusteringen (J) används inte.
- Ursprung för sala75, läst 2026-12-25 i https://github.com/hernan-lc/fastenhancer-students: vikterna släpps under MIT, arkitekturen FastEnhancer är MIT, läraren Inworld Voice Isolator är Apache-2.0. Träningsdata: LibriTTS (CC BY 4.0), VCTK, samt 34 timmar brus och 1 414 rumssvar "från offentliga källor" som inte namnges i de rapporter som lästes. Tidigare uppgift om att träningsdata inte är redovisad var alltså delvis fel.

### Fler ekomodeller (2026-12-25), på användarens fråga

Provat på 18 s ur ep 6 (34–52 s i utdraget), genom appens mix med 10 % zs kvar.

- **dereverb-room** (audiojs/dereverb-room, original anvuew/dereverb_room, BS-RoFormer): 60 MB ONNX, licens GPL-3.0, gjord för rumseko på en röst i mono. Dämpar, återskapar inte. Cirka 1,6–2,8 gånger längre tid än ljudet i molnmiljön (2–4 kärnor); inte provad i webbläsare. Version K = på zs, version M = direkt på linjerat original.
- **restore** (audiojs/restore): 36 MB ONNX, OpenRAIL (kommersiellt bruk tillåtet, men användningsvillkor följer med modellen och ljudet; ett rumsmaterial saknar licens). Mycket snabb. Ändrar både styrka och fas i spektrum. Version L = på zs.
- Uteslutna: desert-ant-labs/clear (egen licens, betallicens vid större användning). Sidon (MIT) och liknande generativa modeller återskapar rösten som vibr och är inte provade.
- Inte provad: NVIDIA RE-USE (OpenMDW-1.1, 9,6 miljoner parametrar, finns för WebGPU).
- Tappat tal på samma 18 s: F 0,90 %, K 0,67 %, M 0 %, L 0,22 %. Väntar på lyssning; valet avgör vilken modell F-032 använder.
- Användaren om F, K, M och L (2026-12-25): F och L är bäst.
- **NVIDIA RE-USE** provad i LiteRT-versionen (16 kHz, OpenMDW-1.1, tillåter fritt bruk). Kräver inget NVIDIA-kort: det finns en version för WebGPU i webbläsaren, inte provad här. Tung: cirka 10 gånger längre tid än ljudet på 4 kärnor i molnmiljön; enligt källan 0,45 s per sekund ljud på grafikdelen i en Mac med M4 Max. Kan enligt NVIDIA dämpa den ena rösten när två pratar samtidigt. Version N = på zs, O = direkt på linjerat original, diskanten över 7 kHz från zs. Tappat tal 0,22 % i båda (F 0,90 %, L 0,22 %). Väntar på lyssning.

### NVIDIA RE-USE som gemensam metod? (2026-12-26)

- Användaren: NVIDIA (N, O) är bättre än F och L i ep 6, särskilt på den manliga rösten. Svårt att skilja N och O åt på det korta klippet. Tappat tal på 41,5 s: idag 0,29 %, F 0,78 %, N 0,19 %, O 0,10 %.
- Webbläsarversion: https://github.com/geronimi73/re-use-demo (MIT, bara egna JS-filer och WebGPU, inga beroenden i motorn; vikterna 38,6 MB från NVIDIA, OpenMDW-1.1). Enligt utvecklaren cirka 0,5 s för 2 s ljud på en MacBook med M3. Koden är läst men inte körd: agentens miljö stoppade det. Den större kostnaden vid 48 kHz undviks om modellen körs i 16 kHz och diskanten över 7 kHz tas från zs, som i klippen.
- Prov på ep 1, 3 och 5 (14 s samtal var, och ett skratt ur ep 5): modellen kördes på den färdiga mixen utan DeepFilterNet (Echo 50 %), 90 % modell. I samtal ändras starka partier inte mer än 2 dB, talförlust 0,25–1,3 % mot 0–0,78 % idag. I skrattet försvann 11 % av de starka partierna (mer än 8 dB). Skrattskydd med samma princip som i kedjan tar tillbaka dem.
- En gemensam metod kräver alltså skrattskydd, och ep 1–5 skulle inte längre låta exakt som idag. Väntar på lyssning.
- Användaren (2026-12-26): NVIDIA-versionen låter bättre även i ep 1, 3 och 5, med mindre eko och naturliga röster. Skrattskyddet är nödvändigt.
- Upplägg för F-032: WPE och den milda ekodämpningen som idag (zs), sedan den automatiska mixen till en kanal, sedan RE-USE i 16 kHz på hela mixen (diskanten över 7 kHz från mixen, 10 % mix kvar). Det är vad klippen för ep 1, 3 och 5 och version N för ep 6 gjorde. N väljs därför före O, trots att O tappade marginellt mindre tal.
- Skrattskyddet i klippen: där modellen sänker mer än 2 dB utöver medianen (full effekt vid 5 dB) och ljudet ligger över 65:e percentilen (full effekt 4 dB över) läggs mixen tillbaka, utvidgat 0,3 s och utjämnat 80 ms.
- Eftersom modellen körs på en färdig mix måste Voice balance läggas på efteråt, som nivå efter vem som talar. Lokala justeringar och Keep original görs mot zs och originalet som idag.
- Innan det publiceras: kontrollera att webbläsarversionen ger samma ljud som LiteRT-klippen, och mät tid och minne på användarens Mac.

### Inbyggt i appen (F-032, B-029), 2026-12-26

- **Steg 1** är som förut och ger samma ljud bit för bit med metoden Previous (kontrollerat på ep 1). **Steg 2** (`js/engine/echo.js`, `echo-worker.js`) kör RE-USE på mixen utan DeepFilterNet (Echo 50 %), i delar om 25,6 s, och sparas med projektet. Sparade projekt från tidigare behöver bara steg 2. DeepFilterNets ljud används aldrig som indata till RE-USE.
- **Motorn** (vendor/reuse) mot LiteRT-versionen som klippen gjordes med: korrelation 0,99995, avvikelse −40 dB på 2 s.
- **Skydd** (`js/engine/echo-dsp.js`, guard): (1) starkt ljud som försvinner, skratt, (2) hål i spektrum när modellen tar bort den ena av två röster, (3) tal som taldetekteringen hör före men inte efter, minst 0,2 s. Där används mixen i stället, mjukt övertonat.
- **Tal i mun på varandra** (två soloröster ur ep 1 respektive 5 lagda på varandra): modellen sänker den ena rösten med 10–19 dB. Hålmåttet ligger under 2,7 dB i vanligt samtal i ep 1, 3 och 5 och mest över 3,4 vid överlapp. Skyddet täckte 86–88 % av tiden vid överlapp, 30 % av skrattklippet och 0 % av vanligt samtal. I ep 6 följer gränsen inspelningens eko, och skyddet täcker 4 % av tiden. Där är det svårare att skilja överlapp från eko, så överlappande tal kan missas.
- **Mickar som hör båda rösterna** (`js/engine/shared.js`): andel tal där mickarna skiljer mindre än 3 dB är 0,06–0,24 i ep 1–5 och 0,76 i ep 6, gräns 0,45. Fördröjningarna hittas automatiskt (26,5 och 3,4 samplingar i ep 6). Röst 2 känns nu igen (24 % av talet).
- **Reserv:** utan WebGPU, med en mjukvaruemulerad grafikdel eller om modellen stannar används Previous.
- Användarens Mac 2026-12-26: hela ep 6 (cirka 34:20) tog cirka 15 minuter i steg 2 (2,3 gånger snabbare än realtid). Steg 1 gick fort, tiden är inte mätt. Ljudet är inte bedömt än.

### Eko som kommer tillbaka i ep 6 (B-042), 2026-12-26

- Användarens exporterade fil (3 min, 11,48 s in i originalutdraget) jämförd med mixen: vid 0:48, 1:39–1:40, 2:34 och 2:39 lägger skyddet tillbaka mixen med ekot kvar. Vid 0:59–1:00 släpper modellen själv igenom ett starkt ljud nästan orört (likhet med mixen över 0,98).
- Hålmåttet i guard innehåller modellens allmänna nivåsänkning (3,6 dB i ep 6, cirka 0,8 i ep 1–5), så median + 2,2 dB blev för känsligt.
- Prototyp utanför appen: ekighet `room` = (median av hål − 1,5) / 1,5, 0–1. Hålgräns max(2,7, 2 · median + 1). Nivågräns 2 + 2 · room, bredd 3 + room dB. Ersättningsljudet, och modellens ljud där likheten med mixen är över 0,955–0,98 i starka partier, får dämpad sen efterklang: beta 1,6 · room, t60 0,8 s, golv −9 dB, stängning 90 ms, 120–3000 Hz (tonas ut till 5000). Räknas på den sparade modellutgången, så steg 2 behöver inte köras om.
- Effekt i filen: skyddet är aktivt 4 % av tiden i stället för 7 %, dämpning av genomsläppt ljud 9 %. Ep 1, 3 och 5: room 0, ingen dämpning i samtalsutdragen. Väntar på lyssning (idag, rättad, utan skydd).
- Användaren om den rättade filen: eko kvar på två ställen, 1:39 (kvinnlig röst i bakgrunden) och 2:41. Där är skyddet fortfarande aktivt. Variant 2: ersättningsljudet får beta 2,4 och golv −15 dB och läggs bara tillbaka till hälften (1 − 0,5 · room). Väntar på lyssning.
- Användaren hör ingen skillnad mellan dagens version, rättad och mjukare. Kontrollerat: filerna skiljer sig, men bara korta stunder (avvikelse −9 till −13 dB, 5–25 % av ramarna över 3 dB på de utpekade ställena). Skyddet förklarar alltså bara en liten del av det eko som hörs. Resten finns kvar i modellens egen utgång. Rättningen är inte värd att bygga in för ljudets skull.
- Rättelse samma dag: användaren tycker att flera av de kommenterade ställena blev bättre i den rättade filen (episod-6-test-rattad). Att ingen skillnad hördes gällde de korta jämförelserna mellan varianterna. Rättningen är alltså värd att bygga in.
- F-033 på användarens Mac (2026-12-26): appen visade 11 % och cirka 8 min kvar i steg 2, alltså uppskattningsvis 9 min i stället för 15. Avsnittets längd och slutlig tid är inte bekräftade.

### Metallisk klang (B-046), 2026-12-26

- Användaren: det processade känns mer metalliskt än det oprocessade. Avsnitt inte angivet.
- Mätt i starkt tal, modellens utgång mot mixen den fick: fasavvikelse 18° i ep 6 mot 2–3° i ep 1, 3 och 5; hopp i dämpningen mellan närliggande frekvenser 5,8 dB mot cirka 2,6; mellan rutor i tid 6,2 mot cirka 2,8.
- Prototyp Naturlig: dämpning per ruta = |modell| / |mix|, begränsad till −14 till +2 dB, utjämnad (1,2 frekvensband, 0,8 rutor, STFT 2048/512), lagd på mixen med mixens fas. Ep 6: fas 1°, hopp 1,9 och 2,2 dB. Fall efter ord på 100 ms i 1–4 kHz −22,4 dB mot −24,4 för modellen och −17,3 för mixen, alltså det mesta av ekodämpningen kvar.
- Mellan: hälften modell, hälften Naturlig. Klipp: metalliskt.mp3. Väntar på lyssning.

### Hela ep 6 exporterad från appen, analyserad 2026-12-26

- 34:22,6, mono mp3 96 kbps, −19,0 LUFS, LRA 5,3 LU, sann topp −0,5 dBFS (målet −1, mp3-kodningen lägger till). Talnivån per minut −19,9 till −22,2 dB. Inga knäppar. En paus över 1,2 s (4:30). Helt tyst sista 2,0 s.
- Ekorättningen B-042 är med: där den förra exporten hade mixen tillbaka (likhet 0,994) är likheten nu 0,972, som i prototypen (0,967).
- Fall efter ord, 1–4 kHz, tid till −20 dB per tvåminutersavsnitt: 100–205 ms, ep 1–5 med gamla metoden 105–175 ms. Mest kvar kring 4:00, 12:20, 16:20, 25:20 och 31:40.
- Bas 60–150 Hz −15,7 dB relativt 200 Hz–4 kHz, ep 1–5 −9 till −11. Övrig klang nära.
- YAMNet: hostning 24:44 (0,60), osäker 28:29 (0,29), skratt 32:07. De sista cirka 4 sekunderna talar 6–7 dB starkare än resten.

### Röst som försvinner i ep 6 (B-049), 2026-12-26

- Originalbit från användaren (15:38–28:18 i den färdiga filen, förskjutning 938,38 s), körd genom steg 1 och jämförd med den exporterade filen.
- Hål i spektrum (samma mått som i guard): vanligt tal i mitten 3,6 dB, 18:46 4–6,5, 19:43 8–9 med nivåfall upp till 11 dB. Gränsen i ekiga inspelningar är 2 · median + 1 = 8,2 sedan B-042, så 18:46 fångas inte alls och 19:43 knappt. Det borttagna vid 19:43 har tonhöjd cirka 190 Hz, alltså den ljusa rösten.
- 120 ställen över 6 dB på 12,5 min, sammanlagt 72 s, däribland skratt och ren efterklang.
- Prototyp Tvåsteg: det borttagna (mix minus modellens utgång) körs en gång till genom modellen, som då behåller den rösten och dämpar dess eko. Resultatet läggs till där hålet är över cirka 4,6–5,8 dB, med faktor 1,5. Kräver ny körning på grafikdelen bara för de ställena, uppskattningsvis 10–15 % av avsnittet. Jämförs med att använda mixen utan modellen. Klipp: rost-tillbaka.mp3.
- Användaren om Tvåsteg och de starkare varianterna: ingen påtaglig skillnad, rösten försvinner fortfarande. Rösterna mätta var för sig efter riktning (osäkert, mickarna hör båda nästan lika): modellen tar bort 5–7 dB av rösterna under cirka 1–2 s på varje ställe, och varianterna lägger tillbaka det. Mot mixen utan modellen är skillnaden alltså liten och kort, och den andra rösten täcker den. Rösten är troligen svag redan i inspelningen. Klipp med original, mix och nu: original-mot-nu.mp3.
- Användaren (2026-12-26): den kvinnliga rösten är starkare både i Original och i mixen utan modellen. Hon tappas alltså i modellsteget. Det borttagna är i median bara 2,7 dB svagare än det som behålls i hela biten, och 18:46 avviker inte från resten, så ställena går inte att hitta säkert med det måttet.
- Ny prototyp: modellen fullt ut i pauser och ordslut, men medan någon pratar blandas en del av det borttagna in igen (Halv 50 %, Hög 80 %). Styrs av modellens egen nivå (12 till 4 dB under 70:e percentilen), stänger på cirka 30 ms. Fall efter ord 1–4 kHz på 100 ms: nu −19,8 dB, Halv −17,2, Hög −16,4, utan modellen −14,8. Klipp: mindre-borttaget.mp3. Väntar på lyssning.
- Användaren om Halv och Hög: rösten försvinner inte lika mycket, men det blir mer eko. Ingen variant ger båda. Rekommendation: ingen ändring för hela avsnittet, rätta enstaka ställen med Echo reduction here, eller dra ner Echo reduction till cirka 75 % om det gäller många.

### Hitta försvunna röster (F-054), 2026-12-27

- Material: originalbiten av ep 6 genom steg 1 i appen, mot samma bit ur den exporterade filen (exakt lika lång förskjutning hela vägen). Inget ändrat i appen.
- Tonhöjden på det borttagna räcker inte: rösterna överlappar i tonhöjd (cirka 120–290 Hz) och 19:43 hamnar på plats 50–65, 18:46 inte alls.
- Riktning fungerar bättre: rösterna når mickarna med tydligt olika fördröjning (1 och 25 sampel vid 48 kHz), så varje frekvens kan räknas till en person. Mått: hur mycket av en persons röst som är borta (minst 2,5–5,5 dB under normal nivå) medan den är minst nästan lika stark som vanligt, summerat över 1 s.
- Resultat: 19:43 på plats 9 av 12,5 min. 18:46 på plats 65, hittas alltså inte (rösten är bara borta i korta stunder om cirka 0,2 s). 24 ställen över 0,3 och 15 över 0,4 på 12,5 min.
- De tolv tydligaste (tid i den färdiga filen): 16:08, 19:04, 19:43, 19:53, 20:05, 20:56, 20:58, 21:11, 21:26, 23:22, 24:42, 26:33. Klipp utan modellen och nu: forsvunna-roster.mp3. Användaren: 19:04, 19:53, 20:56, 20:58, 24:42 och 26:33 är tydliga, på några av de andra märks det mindre. 20:56 och 20:58 är samma ställe och ska slås ihop.
- I appen (`js/engine/lost.js`): samma mått, med fördröjningarna från `useShared` finjusterade mot inspelningen. Poäng = sekunder av bortfall inom 1 s. Gränser: Fewer 0,7 (16 ställen på 12,5 min, alla fem tydliga med), More 0,5 (28, även 18:46). Prövat och bortvalt: hur snabbt ljudet växlar, det skilde inte ut de tydliga ställena med appens spektrum. Tid: cirka 20 s per 12,5 min i node på molnmaskinen, plus rendering.
- Avsnitt med en mick per person (ep 1–5) behöver ett eget mått, nivåskillnaden mellan mickarna i stället för fördröjningen. Inte provat.
