# HANDOFF

Rules version: 1.18
Inventory: 2026-12-20
Project language: English (product text and README; default for new projects, the user has not chosen otherwise)
Publishing method: none yet, depends on the platform choice (D-003)

## Syfte

En lättanvänd app som gör inspelat poddljud redo att publicera: mindre rumseko, jämna nivåer, klippning och export. Så nära studioljud det går utan att rösterna låter bearbetade.

## Nuläge

- 2026-12-20: Repot var tomt (inga commits, branches, issues eller pull requests). Planen från chatten är inlagd. Ingen appkod finns.
- 2026-12-20: Ljudtest på sex korta ställen ur två avsnitt. Varianter skickade till användaren i chatten, väntar på bedömning. Prototypen ligger på branchen claude/sound-test ([wip], ska inte mergas som den är).

## Nästa steg

1. D-002: ljudversion vald. Användaren lyssnar på hela avsnitt ett, därefter provas fyra avsnitt till.
2. D-001: DeepFilterNet provas i omgång 2 (användaren godkände nedladdningen 2026-12-20). Räcker det inte: jämför fler gratis ekometoder. Hugging Face nås inte från agentens miljö.
3. D-003: prova om kedjan går att köra i webbläsare (hastighet och minne) innan plattformen beslutas av användaren.
4. Därefter bygge, se BACKLOG.md.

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

## One-time actions

- Secret scanning med push protection och Dependabot security updates: på (kontrollerat 2026-12-20).
- Dependabot alerts: kunde inte läsas från agentens miljö 2026-12-20.
- CodeQL default setup: inte påslaget/kontrollerat, görs när det finns kod (F-010).

## Miljö

- 2026-12-20: Agenten kan pusha till main. GitHub nås bara för anslutna repon, inte konto-övergripande.

## Documentation map

- Designskisser (privat Design-artefakt, 2026-12-21): https://claude.ai/artifact/MqTMxcLPhFQFgGnVDSLs5x – A mörk med checklista under, B ljus med sidopanel, C reglage under och checklista till höger med översikt och zoom, start och analys. Vald riktning: C (2026-12-21). Klipp ligger kvar markerade (Show som standard, Fold som val) och reglagen visar mått. Checklistan visar även starka ställen, inte bara skratt.

- [docs/plan.md](docs/plan.md): bakgrund, ljudkrav, upplägg, risker och testplan
- [BACKLOG.md](BACKLOG.md): backlog och körförslag
