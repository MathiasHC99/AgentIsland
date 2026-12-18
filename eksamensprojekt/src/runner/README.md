# Runner · Advanced med Docker

Runneren kører på din computer og modtager én opgave ad gangen fra n8n. Codex foreslår ændringer med en lokal model. Runneren kontrollerer ændringerne, kører tests og pusher til `issue-N`. n8n håndterer pull requests.

## Første start

Brug Node.js 24, Git, Docker Desktop med Linux-containere og en lokalt hentet Ollama-model. Kør kommandoerne fra `eksamensprojekt` i PowerShell.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
ollama pull qwen3.5:4b
```

Udfyld din lokale `.env`. Hold tokens ude af Git, prompts og screenshots.

| Variabel | Værdi |
| --- | --- |
| `GITHUB_OWNER`, `GITHUB_REPO` | Ejer og reponavn hver for sig |
| `GITHUB_TOKEN` | Adgang til at læse issues og hente og pushe kode. Opret `Flagged` manuelt, hvis tokenet ikke kan oprette labels. |
| `RUNNER_TOKEN` | En separat, tilfældig hemmelighed til n8n |
| `RUNNER_PORT` | Standard er `4174` |
| `FACTORY_MODEL` | `qwen3.5:4b` |
| `AGENT_MODELS` | Valgfri absolut sti, hvis modellerne ligger uden for `~/.ollama/models` |

```powershell
npm.cmd run docker:setup
npm.cmd run verify:docker
npm.cmd run runner:docker
```

Første kommando bygger agentens image og tester forbindelsen til modellen. Den næste afprøver testcontaineren. Lad den sidste kommando køre. Ved senere starter kan du bruge `docker start agentisland-ollama` og derefter `npm.cmd run runner:docker`.

## Forbind n8n på Oracle

Åbn en anden PowerShell. Erstat nøglesti og værtsnavn, og hold SSH-forbindelsen åben.

```powershell
ssh -i "STI_TIL_NØGLE" -N -R 127.0.0.1:4174:127.0.0.1:4174 -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 ubuntu@ORACLE_IP
```

På VM’en forbinder [systemd-tjenesten](../../n8n/agentisland-runner.service) n8n-containeren med SSH-tunnelen via socat. Den forventer `n8n-starter-n8n-1` på `172.18.0.3` og gateway `172.18.0.1`. Kontrollér adresserne før installation. Hold port 4174 lukket for offentlig adgang.

Ved første installation på Ubuntu skal socat og iptables være installeret. Kør fra `eksamensprojekt` på VM’en efter gennemgang af tjenesten.

```sh
sudo cp n8n/agentisland-runner.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now agentisland-runner.service
```

Følg [n8n-vejledningen](../../n8n/README.md) for at teste forbindelsen og starte workflows.

## Når noget går galt

- **Model** · Kør `npm.cmd run docker:check` og kontrollér modellen med `docker exec agentisland-ollama ollama list`.
- **Stuck** · Se tidsstemplet i `.agentisland-factory/issue-N-last-error.json` eller `issue-N-test-failure.json`. Erstat N med nummeret. Loggene kan indeholde privat kode.
- **Genstart** · Vent til n8n har hentet resultatet. Runneren gemmer jobstatus i hukommelsen. Et job har højst 30 minutter.

## Hvad har agenten adgang til?

Agenten får udvalgt kildetekst og kan nå Ollama via loopback i et lukket Docker-miljø. Den får hverken GitHub-token eller adgang til hele arbejdsmappen. En separat container tester koden uden netværk. Fejl stopper push.

Den oprindelige Basic B-start med `npm.cmd run runner` bruger som standard lokal Codex CLI. Brug `runner:docker` til Advanced.
