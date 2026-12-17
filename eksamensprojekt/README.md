# Eksamensprojekt – softwarefabrik

Kør kommandoerne fra `eksamensprojekt/` med Node.js 24. Brug `.env.example` som skabelon, hvis du mangler en lokal `.env`.

- [Basic A-rapporten](docs/AgentIsland-Basic-A.docx) beskriver arbejdet med [skakspillet](games/chess/index.html).
- [n8n-vejledningen](n8n/README.md) beskriver GitHub og workflow-import. JSON-filerne ligger i `n8n/`.
- [Basic B-vejledningen](src/runner/README.md) gennemgår opsætning og kørsel med `npm.cmd run runner`.
- `npm.cmd test` kører lokale tests. GitHub-scripts i `scripts/` bruger den rigtige GitHub-konto. Scriptet `test-github-issue.mjs` kan oprette et issue.
- `agentisland-basic-b.patch` er en historisk patch med de oprindelige stier. Den indgår ikke i opstarten.

Runneren kloner GitHub-repositoriet. På grene med den opdelte struktur må den kun ændre `eksamensprojekt/games/`. På ældre grene bruger den fortsat `games/`. Brug den sti, der findes på opgavens gren, i specifikationen.