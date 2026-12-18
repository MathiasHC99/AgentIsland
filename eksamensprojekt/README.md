# Eksamensprojekt – softwarefabrik

Kør kommandoerne fra `eksamensprojekt/` med Node.js 24. Brug `.env.example` som skabelon, hvis du mangler en lokal `.env`.

- [Basic A-rapporten](docs/AgentIsland-Basic-A.docx) beskriver arbejdet med [skakspillet](factory%20projects/chess/index.html).
- [Basic B, issue #11](docs/Basic-B-Issue-11.docx) dokumenterer spørgsmål, genstart og udfald. Se også [forslag til screenshots](docs/Basic-B-screenshots.md).
- [n8n-vejledningen](n8n/README.md) beskriver GitHub og workflow-import. JSON-filerne ligger i `n8n/`.
- [Basic B-vejledningen](src/runner/README.md) gennemgår opsætning og kørsel med `npm.cmd run runner`.
- `npm.cmd test` kører lokale tests. GitHub-scripts i `scripts/` bruger den rigtige GitHub-konto. Scriptet `test-github-issue.mjs` kan oprette et issue.
- `agentisland-basic-b.patch` er en historisk patch med de oprindelige stier. Den indgår ikke i opstarten.

## Factory projects

Runneren opretter først branchen `issue-N` i en midlertidig klon. Når agenten har lavet en reel ændring, samler runneren resultatet under `eksamensprojekt/factory projects/issue-N/` på branchen og pusher den. Workflow 04 åbner en pull request. Mappen kommer først med på `main`, når du merger.

Vil du bygge videre på et eksisterende projekt, så skriv kildestien i issue-beskrivelsen, fx `eksamensprojekt/factory projects/chess/` eller `eksamensprojekt/factory projects/issue-12/`. Runneren kopierer kilden til arbejdsområdet og bevarer originalen. Ældre henvisninger til `eksamensprojekt/games/chess/` virker også. Uden kildesti starter et nyt issue i en tom mappe. Det oprindelige Basic A-skakspil er bevaret i `chess/`.
