# Basic B · n8n på Oracle og lokal runner

n8n læser GitHub, håndterer labels og kommentarer og åbner PR. Runneren verificerer ejer, godkendelse og specifikation mod GitHub, starter Codex med lokal Ollama og pusher kun til issue-N. Du gennemgår selv PR og merger.

## Start

1. Brug Node.js 24, Git, Codex CLI og Ollama. Kopiér .env.example til .env i eksamensprojektmappen ved en ny installation. Angiv ejer, repo, GITHUB_TOKEN til at læse issues og pushe kode, et separat RUNNER_TOKEN og en lokal FACTORY_MODEL med tool calling. Angiv CODEX_BIN ved behov for en direkte sti til codex.exe på Windows.
2. Start `npm.cmd run runner`. Hold runneren på 127.0.0.1. Start SSH i en anden PowerShell med din egen nøgle og Oracle-vært. Lad begge terminaler køre.

```powershell
ssh -i "STI_TIL_NØGLE" -N -R 127.0.0.1:4174:127.0.0.1:4174 -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 ubuntu@ORACLE_IP
```

## Projektmapper og kontrol før push

Runneren skifter først til `issue-N` i en midlertidig klon. Codex arbejder i en midlertidig mappe med en eventuel kopi af [kildeprojektet](../../README.md#factory-projects). Runneren sammenligner filerne med udgangspunktet før den pakker resultatet til PR'en i `eksamensprojekt/factory projects/issue-N/`. En uændret kopi giver Stuck. Ved review på en eksisterende branch genbruges PR-mappen.

Runneren afviser ændringer uden for det valgte projekt, før den committer. Det er en kontrol af Git-ændringerne og garanterer ikke isolation af agentens læseadgang. Runneren opretter et separat CODEX_HOME under den Git-ignorerede mappe `.agentisland-factory` for hvert forsøg og fjerner det bagefter.

## Hvis kodeagentens svar bliver afvist

Codex kører med `read-only`. Runneren sender små tekstprojekter via standardinput (højst 64 filer og 32.000 tegn inklusive stier). Codex foreslår ændringer i `edits` med relativ sti, entydig søgetekst og erstatning. Tom søgetekst er kun til nye filer. Runneren anvender ændringerne i den midlertidige klon og kontrollerer ændrede JS- og MJS-filer med `node --check`. Det kontrollerer syntaks. Funktionaliteten skal stadig afprøves ved review.

Runneren giver Codex CLI `result.schema.json` via `--output-schema`. Den kontrollerer selv, at svaret indeholder ét JSON-objekt med `status` (done, question eller stuck) og en ikke-tom `message`. Den accepterer også et enkelt objekt i en Markdown-kodeblok eller med forklarende tekst. Manglende, ugyldige og flertydige svar giver Stuck uden commit eller push.

Efter en afsluttet CLI-kørsel med ugyldigt svar gemmes den seneste fejl for hvert issue i `eksamensprojekt/.agentisland-factory/issue-N-last-error.json` ved start via npm. Filen indeholder højst 8.000 tegn af svaret. Runneren skjuler de kendte GitHub- og runner-tokens. Der kan stadig stå følsomme oplysninger i filen. Hold den lokal. Den ignoreres af Git, og n8n får kun fejltypen. Et tidligere fejlsvar bliver liggende efter et vellykket forsøg, så tjek tidsstemplet.

Hvis agenten svarer done uden en Git-ændring, gemmer runneren også svaret i den lokale fejlfil. Feltet `actions` viser op til 100 registrerede kommandoer, filændringer og fejl som hændelsestyper med status. Kommandoernes indhold logges ikke her. En tom liste viser, at runneren ikke registrerede sådanne afsluttede hændelser. Kontrollér både værktøjsadgang og modeladfærd, før du prøver igen.

## Oracle

Den testede vej går fra n8n-starter-n8n-1 (172.18.0.3) til socat på 172.18.0.1:4174 og videre til SSH på 127.0.0.1:4174. Behold GatewayPorts no. Port 4174 skal ikke åbnes offentligt. Tailscale bruges ikke.

Valgfri permanent drift af socat på denne VM. Gennemgå n8n/agentisland-runner.service først. Den overtager den manuelle iptables-regel og fjerner den ved stop. Den starter kun ved det forventede IP-par. Ved ændrede Docker-adresser skal du kontrollere IP, opdatere tjenesten og eventuelt workflow-adresserne og genstarte tjenesten. SSH skal fortsat startes fra pc'en.

Fra projektroden i PowerShell:

```powershell
scp -i "STI_TIL_NØGLE" eksamensprojekt/n8n/agentisland-runner.service ubuntu@ORACLE_IP:~/
```

På Oracle kontrolleres først tjenesten og den manuelle proces. Stop kun din egen midlertidige socat-proces på 172.18.0.1:4174. Lad sshd være i fred.

```bash
sudo systemd-analyze verify "$HOME/agentisland-runner.service"
sudo ss -tlnp | grep 4174
# Erstat PID med det aktuelle socat-nummer efter kontrol
kill PID
sudo install -m 0644 "$HOME/agentisland-runner.service" /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now agentisland-runner.service
sudo systemctl status agentisland-runner.service
sudo docker exec n8n-starter-n8n-1 node -e "fetch('http://172.18.0.1:4174/health').then(r=>console.log(r.status))"
```

Forvent 401 uden token. Stop permanent drift med `sudo systemctl disable --now agentisland-runner.service`.

## Import og test i n8n

- Deaktivér den manuelle 02 og tidligere kopier. Importér 01-refine, 02b-start, 03-track og 04-collect-results som inaktive workflows. Kontrollér repo MathiasHC99/AgentIsland og opret alle statuslabels, inkl. Waiting for you og Stuck.
- Vælg ejerens GitHub API-credential på alle GitHub-kald med læse- og skriveadgang til Issues og Pull requests. Behold Ollama-adressen i 01, hvis den allerede fungerer.
- Opret én Header Auth-credential med navn Authorization og værdien Bearer efterfulgt af ét mellemrum og RUNNER_TOKEN fra .env. Vælg den på Check runner og Start agent i 02B samt Fetch result i 04. Del ikke tokenet. Test med en separat HTTP Request GET http://172.18.0.1:4174/health med denne credential. Forvent 200 og busy=false ved ledig runner.
- Kontrollér køen før aktivering. 02B starter én ejeroprettet opgave med kun Approved som status. 04 henter resultatet hvert minut. Ved genstart mister runneren hukommelsen om jobbet. Efter to minutter fra Building markeres en manglende kørsel Stuck. Gennemgå branchen før ny godkendelse.
- Test med et nyt Ideas-issue. Gennemgå specifikationen og erstat Ready for approval med Approved. Et spørgsmål giver Waiting for you, hvor en almindelig ejerkommentar genoptager opgaven. Fejl eller timeout på 30 minutter giver Stuck. Ved succes opretter eller opdaterer n8n PR til main og sætter Your QA. Gennemgå, test og merge selv. 03 registrerer merge eller lukket issue som Done.
- Kør `npm.cmd test` fra eksamensprojekt. Lokale tests simulerer GitHub og agenten. Verificér hele forløbet i n8n med en rigtig opgave før eksamen.
