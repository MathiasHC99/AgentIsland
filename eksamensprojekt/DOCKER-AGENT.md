# Advanced – isoleret coding agent

Denne del dækker isolation. Runnerens egne funktionstests, Flagged og testresultater i PR er en separat opgave.

## Første start på Windows

Kør i eksamensprojekt på den maskine, der har Docker Desktop (Linux containers), Node 24, Git, modeldata og runnerens eksisterende .env. Behold n8n på Oracle og den eksisterende tunnel. Vælg et tidspunkt uden aktive jobs. Genstart af runneren sletter aktuelle resultater i hukommelsen.

1. Start Docker Desktop. Kør npm.cmd run docker:setup. Første build kræver internet på værten. Kun modellen bliver stående. CPU er standard. Har du modellen et andet sted, sæt AGENT_MODELS i .env til den absolutte sti til models-mappen.
2. Vent på "Docker agent OK". Kontrollen bruger en kort prompt og hverken opretter et issue eller pusher. Kør npm.cmd run docker:check for at gentage den.
3. Stop den gamle runner med Ctrl+C, hvis den kører. Start npm.cmd run runner:docker. Port og API er uændrede. Hvis du vil bruge npm.cmd run runner permanent med Docker, angiv AGENT_MODE=docker i .env. Uden variablen bruger den almindelige start Basic B.
4. Afprøv et nyt lille issue. Under kørsel viser docker ps en agentisland-job-container og agentisland-ollama. Gem output fra docker:check samt issue og PR som dokumentation.
5. Stop runneren med Ctrl+C efter jobbet. Kør docker stop agentisland-ollama for at stoppe modellen. Kør docker start agentisland-ollama før næste start.

## Grænser og kontrol

Ollama bruger network_mode none. Hver Codex-container deler kun Ollamas netværksnamespace via container-ID. Begge har loopback uden ekstern netværksadapter. Ollama ser den lokale models-mappe skrivebeskyttet. Agenten får hverken mappen, Git-checkout, .env, SSH-nøgler eller Docker-socket monteret. Den kører som UID 1000 med skrivebeskyttet rod og midlertidigt lager. Kontrollér med docker inspect --format '{{.HostConfig.NetworkMode}}' agentisland-ollama (forvent none).

Runneren sender udvalgt kildetekst og den godkendte opgave over stdin. Undgå hemmeligheder i kode og issue-tekst. Runneren validerer svaret, skriver filerne og håndterer Git. Den lokale Ollama-tjeneste på Windows bruges ikke i Docker-tilstand. Ved fejl stopper Docker-tilstand uden at starte Codex på værten.

Ved fejl i docker:check kontrollér Docker Desktop, docker logs agentisland-ollama og docker exec agentisland-ollama ollama list. På en langsom CPU kan første modelkald overskride testens fem minutter. En mislykket kontrol er ikke en gennemført test.
