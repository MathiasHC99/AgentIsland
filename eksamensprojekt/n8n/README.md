# n8n · fire aktive workflows

Start [runneren](../src/runner/README.md), og importér disse JSON-filer via **Import from File**. Lad dem være inaktive, mens du sætter forbindelserne op.

| Fil | Opgave |
| --- | --- |
| [01 AgentIsland Basic A - Refine an issue.json](01%20AgentIsland%20Basic%20A%20-%20Refine%20an%20issue.json) | Skriver specifikationen og behandler ejerens svar. |
| [02b-start.json](02b-start.json) | Sender én godkendt opgave til en ledig runner. |
| [04-collect-results.json](04-collect-results.json) | Henter resultatet, skriver spørgsmål og fejl eller åbner og opdaterer en PR. |
| [03-track.json](03-track.json) | Følger PR’en og sætter `Done` ved merge eller lukket issue. |

1. Opret et nyt workflow i din eksisterende n8n-instans. Åbn menuen med de tre prikker, vælg **Import from File** eller **Import JSON**, og vælg `01 AgentIsland Basic A - Refine an issue.json`. Gentag i to nye workflows med `02-start.json` og `03-track.json`.
2. Vælg en **GitHub API**-credential på alle HTTP Request-noder, der kalder GitHub. Brug en token til kontoen `MathiasHC99` med adgang til dette repository, læse- og skriveadgang til Issues og læseadgang til Pull requests. Workflowet genkender ejerens egne svar og AI-kommentarer skrevet fra denne konto.
3. **Draft specification** kalder Ollama på n8n-serverens interne adresse `http://ollama:11434/api/chat` med **Authentication** sat til **None**. Modellen er `qwen3:4b`. Prompt og model kan ændres under **JSON Body**. Ollama modtager titel, beskrivelse, tidligere forslag og dine opfølgende kommentarer. På en anden n8n-installation skal adressen pege på en Ollama-server, som den installation kan nå.
4. Gem alle tre workflows. Du kan først bruge **Execute Workflow** på forfiningen med issue #1. Se efter én kommentar med opgaveforslaget og labelen **Ready for approval**. En ny kørsel uden feedback skal lade issuet stå. Publicér eller aktivér hvert workflow, når tidsplanerne skal køre.

## Forbindelser

1. **GitHub** · Kontrollér ejer og repository i alle fire workflows. Vælg din egen GitHub API-forbindelse med læse- og skriveadgang til Issues og Pull requests på GitHub-noderne.
2. **Ollama** · I 01 bruger *Draft specification* modellen `qwen3:4b` på `http://ollama:11434/api/chat`. Tilpas adressen til din n8n-server. Denne model omskriver opgaven.
3. **Runner** · Opret en Header Auth-credential med navnet `Authorization` og værdien `Bearer <RUNNER_TOKEN>`. Erstat pladsholderen med den hemmelige værdi fra runnerens lokale `.env`. Vælg den på *Check runner* og *Start agent* i 02b samt *Fetch result* i 04.
4. Test `GET http://172.18.0.1:4174/health` fra n8n med samme credential. En ledig runner svarer med HTTP 200 og `busy: false`. Adressen gælder den beskrevne Oracle-opsætning.

## Før du publicerer

Opret disse labels i GitHub. Brug én status ad gangen. Tjek, om der allerede ligger godkendte opgaver i køen, før du publicerer de fire workflows.

| Status | Hvad sker der? |
| --- | --- |
| `Ideas` → `Refining` | 01 laver et udkast ud fra titel, beskrivelse og feedback. |
| `Ready for approval` | Kommentér for at få en ny version, eller skift til `Approved`. |
| `Approved` → `Building` | 02b starter arbejdet på branchen `issue-N`. |
| `Waiting for you` | Svar på issuet. Dit svar som ejer genstarter automatisk opgaven. |
| `Stuck` | Læs fejlen, tilføj en rettelse, og skift til `Approved` for at prøve igen. |
| `Your QA` | Afprøv PR’en. Merge, eller giv feedback på issuet og skift til `Approved`. |
| `Done` | Forløbet er afsluttet. |

`Flagged` er en ekstra advarsel. Gennemgå ændringer i eksisterende tests eller `.github/`, inden du godkender.

## Prompt og test

I *Draft specification* skal modellen beskrive mål, opgave, afgrænsning, acceptkriterier og åbne spørgsmål. Afprøv 01 med et nyt `Ideas`-issue. Svar på et spørgsmål, og kontrollér, at næste udkast bruger svaret.

Workflowtesten i [n8n-factory.test.mjs](../tests/n8n-factory.test.mjs) læser stadig `01-refine.json`. Mangler filen lokalt, stopper testen ved indlæsning. En bestået test af den gamle fil verificerer ikke den nye prompt.
