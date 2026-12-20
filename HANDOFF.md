# HANDOFF

Rules version: 1.18
Inventory: 2026-12-20
Project language: English (product text and README; default for new projects, the user has not chosen otherwise)
Publishing method: none yet, depends on the platform choice (D-003)

## Syfte

En lättanvänd app som gör inspelat poddljud redo att publicera: mindre rumseko, jämna nivåer, klippning och export. Så nära studioljud det går utan att rösterna låter bearbetade.

## Nuläge

- 2026-12-20: Repot var tomt (inga commits, branches, issues eller pull requests). Planen från chatten är inlagd. Ingen kod finns och inget ljud är testat.

## Nästa steg

1. D-001: välj ut metoder och kontrollera licenser, förbered ljudtestet. Kan göras utan provklipp.
2. D-002: ljudtest på riktigt material. Väntar på provklipp från användaren.
3. D-003: plattform (webbapp eller Mac-app). Beslutas av användaren.
4. Därefter bygge, se BACKLOG.md.

## Decisions

Användarens beslut 2026-12-20:

- Inga inköp till produktionen: inga betalda program, abonnemang eller molntjänster.
- Podden har ingen reklam idag men kan få det. Allt som används måste därför tillåta kommersiellt bruk.
- Appen ska kunna släppas som öppen källkod om den blir bra. Det räcker att den fungerar för användaren till en början.
- Naturliga röster går före helt ekofritt ljud. Det som stör mest är röster som låter bearbetade.
- Intro, outro och musik ingår inte i dagsläget.
- Export är oftast mono mp3, 96 kbps.

## One-time actions

- Secret scanning med push protection och Dependabot security updates: på (kontrollerat 2026-12-20).
- Dependabot alerts: kunde inte läsas från agentens miljö 2026-12-20.
- CodeQL default setup: inte påslaget/kontrollerat, görs när det finns kod (F-010).

## Miljö

- 2026-12-20: Agenten kan pusha till main. GitHub nås bara för anslutna repon, inte konto-övergripande.

## Documentation map

- [docs/plan.md](docs/plan.md): bakgrund, ljudkrav, upplägg, risker och testplan
- [BACKLOG.md](BACKLOG.md): backlog och körförslag
