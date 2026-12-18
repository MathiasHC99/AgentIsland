# Eksamensprojekt · softwarefabrik

Jeg skriver en idé i GitHub. n8n får en lokal model til at præcisere opgaven. Når jeg godkender den, starter runneren Codex i Docker. Runneren tester ændringerne, før n8n åbner eller opdaterer en pull request (PR). Jeg gennemgår selv resultatet og beslutter, om det skal merges.

## Kom i gang med Advanced

1. [Start runneren og Docker](src/runner/README.md) på din computer.
2. [Importér de fire workflows i n8n](n8n/README.md), og kontrollér forbindelsen.
3. Opret et issue som repoets ejer, og giv det labelen `Ideas`. Beskriv gerne, hvordan du vil afprøve resultatet.
4. Læs forslaget ved `Ready for approval`. Skriv en kommentar for at få det rettet, eller skift til `Approved`.
5. Når opgaven når `Your QA`, gennemgå ændringerne og prøv løsningen. Skriv feedback på issuet, og sæt `Approved` igen for at fortsætte på samme branch. Merge først, når du er tilfreds.

## Fem eksempler

| Opgave | Issue og PR | Hvad viser den? |
| --- | --- | --- |
| Chess | [#12](https://github.com/MathiasHC99/AgentIsland/issues/12) · [PR #13](https://github.com/MathiasHC99/AgentIsland/pull/13) | En træktæller i et eksisterende spil |
| Digit Cat | [#14](https://github.com/MathiasHC99/AgentIsland/issues/14) · [PR #15](https://github.com/MathiasHC99/AgentIsland/pull/15) | Hvorfor udseendet skal vurderes manuelt |
| Light Switch | [#16](https://github.com/MathiasHC99/AgentIsland/issues/16) · [PR #17](https://github.com/MathiasHC99/AgentIsland/pull/17) | En ny opgave mens en anden venter på QA |
| Dice Roller | [#18](https://github.com/MathiasHC99/AgentIsland/issues/18) · [PR #20](https://github.com/MathiasHC99/AgentIsland/pull/20) | Agenten spørger og fortsætter efter svar |
| Password Generator | [#19](https://github.com/MathiasHC99/AgentIsland/issues/19) · [PR #22](https://github.com/MathiasHC99/AgentIsland/pull/22) | En syntaktisk gyldig løsning kan give forkert længde |

Se [projektfilerne på main](factory%20projects/). Forslag, der stadig er til gennemgang, ligger på deres PR-branch.

## Test

Kør fra `eksamensprojekt` med Docker startet og agentens image bygget.

```powershell
npm.cmd test
npm.cmd run verify:docker
```

Den første kommando tester fabrikken. Den anden afprøver en gyldig og en ugyldig side. Her er én bevidst fejl forventet, når sidste linje siger `Docker verification OK`.

I en PR betyder `0 project test files`, at runneren ikke fandt projekttests. Afprøv stadig kravene i browseren.
