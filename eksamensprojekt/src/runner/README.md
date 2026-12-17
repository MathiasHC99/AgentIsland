# Basic B · automatisk softwarefabrik

n8n starter én godkendt opgave ad gangen via runneren. Runneren tjekker GitHub-ejeren og den seneste godkendelse, bruger den raffinerede specifikation og ejerens efterfølgende kommentarer, starter Codex CLI på en lokal Ollama-model og pusher kun til `issue-N`. En separat n8n-kørsel henter resultatet og udløser PR eller statusændring. Ingen automatisk merge.

## Start lokalt

1. Installer en aktuel Codex CLI og Git. Start Ollama og brug `ollama list` til at vælge en lokal model med tool calling. Se `.env.example`. `GITHUB_TOKEN` skal tilhøre ejeren af opgaverne og have **Issues**, **Contents** og **Pull requests** med læse-/skriveadgang til netop dette repo. Angiv en separat `RUNNER_TOKEN` og `FACTORY_MODEL`. Del ikke tokens i chat eller Git.
2. Kør `npm.cmd run runner` i PowerShell fra projektroden. Hvis Codex på Windows kun vises som en `.cmd`-fil, peg `CODEX_BIN` på den native `codex.exe`. Hvis Codex eller modellen fejler, går opgaven til `Stuck`; der bruges ingen skyfallback.
3. I n8n: Importér `n8n/02b-start.json` og `n8n/04-collect-results.json`. Vælg **Header Auth** på begge HTTP-noder: navn `Authorization`, værdi `Bearer <RUNNER_TOKEN>`. Brug kun loopback eller en privat, autentificeret forbindelse. Standard-URL virker kun, hvis n8n kan nå runnerens loopback. Docker og Oracle har deres egen loopback. Publicér ikke runnerporten udadtil. Kør n8n lokalt på samme maskine eller opsæt en privat tunnel med en separat adgangskontrol, før workflowet aktiveres.
4. Deaktivér det gamle `02 · Start an approved issue`, så det ikke tager opgaver manuelt ved siden af Basic B. Behold `01-refine` og `03-track` aktive, og aktivér de to nye workflows. `03-track` opdaterer efter review/merge som før.
5. For et gammelt issue med `Building` (fx #9): Kontrollér, at der ikke allerede arbejdes manuelt på det. Fjern `Building`, og sæt `Approved` igen som ejer. Nye runder overtager ikke historiske `Building`-opgaver automatisk. Kør start-workflowet og derefter indsamlingen, eller vent på tidsplanen. Se efter `Your QA` og en PR, eller en forklarende kommentar med `Waiting for you` / `Stuck`.

## Udfald

- **done:** kræver ændrede filer og et push til `issue-N`; indsamleren finder eller opretter PR til `main`, så ejeren kan gennemgå den.
- **question:** indsamleren poster spørgsmålet og sætter `Waiting for you`. Ejerens næste almindelige svar i samme issue genåbner godkendelsen. Kun ejerkommentarer medtages i næste forsøg.
- **stuck:** indsamleren poster årsagen. Ejeren kan fjerne status og tilføje `Approved` for et nyt forsøg. Tid til checkout og agentkørsel har en samlet grænse på 30 minutter.
- Et afbrudt run gemmes lokalt som en aktiv opgave; indsamleren rapporterer `Stuck` efter genstart, så ejeren kan gennemgå branchen før retry. Der må kun køre én runnerproces.
- Runneren må som standard kun committe kode under `games/`. Specifikationen i test #9 skal derfor placere motivet dér. Kodeagenten får ikke GitHub-tokenet som miljøvariabel. Det er **ikke** Advanced Docker-isolation. Ingen automatisk ændring af fabrikkens egen kode, GitHub-workflows eller hemmeligheder.

Lokale tests: `npm.cmd test`. De automatiske tests bruger falske GitHub-svar og en testagent; foretag en rigtig test fra n8n med din egen Ollama og GitHub-konfiguration, før du kalder Basic B demonstreret.
