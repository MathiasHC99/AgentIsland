# Basic A i AgentIsland

De tre workflows bruger GitHub Issues i `MathiasHC99/AgentIsland`. Hvert workflow tjekker GitHub hvert tredje minut. De behandler issues oprettet af `MathiasHC99`. Kodeagenten startes manuelt.

## Import i n8n

1. Opret et nyt workflow i din eksisterende n8n-instans. Åbn menuen med de tre prikker, vælg **Import from File** eller **Import JSON**, og vælg `01 AgentIsland Basic A - Refine an issue.json`. Gentag i to nye workflows med `02-start.json` og `03-track.json`.
2. Vælg en **GitHub API**-credential på alle HTTP Request-noder, der kalder GitHub. Brug en token til kontoen `MathiasHC99` med adgang til dette repository, læse- og skriveadgang til Issues og læseadgang til Pull requests. Workflowet genkender ejerens egne svar og AI-kommentarer skrevet fra denne konto.
3. **Draft specification** kalder Ollama på n8n-serverens interne adresse `http://ollama:11434/api/chat` med **Authentication** sat til **None**. Modellen er `qwen3:4b`. Prompt og model kan ændres under **JSON Body**. Ollama modtager titel, beskrivelse, tidligere forslag og dine opfølgende kommentarer. På en anden n8n-installation skal adressen pege på en Ollama-server, som den installation kan nå.
4. Gem alle tre workflows. Du kan først bruge **Execute Workflow** på forfiningen med issue #1. Se efter én kommentar med opgaveforslaget og labelen **Ready for approval**. En ny kørsel uden feedback skal lade issuet stå. Publicér eller aktivér hvert workflow, når tidsplanerne skal køre.

## Fra idé til gennemgang

| Workflow | Sådan bruger du det |
|---|---|
| 01 · Refine an issue | Opret et GitHub-issue med **Ideas**. n8n sætter **Refining**, beder AI’en om formål, opgave, afgrænsning, acceptkriterier og åbne spørgsmål, skriver svaret som kommentar og sætter **Ready for approval**. Skriv en ny kommentar fra din GitHub-konto for at få forslaget revideret. |
| 02 · Start an approved issue | Når du er tilfreds, sætter du **Approved** i GitHub. Workflowet kontrollerer, hvem der satte labelen, og vælger én godkendt opgave, når ingen er i **Building**. Start selv kodeagenten, giv den issuet og den godkendte specifikation, og arbejd på branchen `issue-N`, hvor N er issue-nummeret. Besvar agentens spørgsmål i sessionen. |
| 03 · Track pull requests | Åbn en pull request fra `issue-N` i dette repository til `main`, med resumé og testresultater. Når PR’en er klar til gennemgang, sætter n8n **Your QA**. Giv feedback og sæt **Approved** igen ved behov. En merget PR eller et lukket issue giver **Done**. Brug gerne `Closes #N` i PR-beskrivelsen, så GitHub også lukker issuet ved merge. |

Ekstra labels som `documentation` bevares ved et statusskift. Workflowet til fejlmail har sin egen webhook. Fejl i disse tre workflows kan ses under **Executions** i n8n.

## Skift til Basic B
Importér de opdaterede 01, 02B, 03 og 04. Deaktivér den manuelle 02 og tidligere kopier. Følg [opsætningen af runner og n8n](../src/runner/README.md) før aktivering.
