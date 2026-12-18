# AgentIsland

Her kan du udforske en ø og give opgaver til et AI-team. Øen kører uafhængigt af [eksamensprojektets softwarefabrik](../eksamensprojekt/README.md).

## Start lokalt

Brug Node.js 24. Kør fra `island` i PowerShell.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd run dev
```

Åbn [localhost:4173](http://localhost:4173). Tryk **V** for førstepersonsperspektiv, bevæg dig med **WASD**, og tryk **E** ved en station.

## Prøv en opgave

1. Vælg en lokal model i Ollama, eller tilføj `OPENAI_API_KEY` i `.env`. Genstart serveren efter ændringer.
2. Opret et job ved **Workbench**, vælg model og tryk **Run with AI team**.
3. Hold fanen åben, mens teamet arbejder. Du kan se og hente selvstændige HTML-resultater.

Job og resultater gemmes i browseren. Terrænændringer gælder kun for det aktuelle besøg.

Du kan slå mailbeskeder til med `N8N_WEBHOOK_URL` og `N8N_WEBHOOK_TOKEN`. Vælg modtager i dit eget n8n-workflow. Den hostede udgave bruger sine egne indstillinger.

## Udvikling

- `npm.cmd test` tester øen.
- `npm.cmd run build` bygger til `island/dist/server/`, når du kører fra denne mappe.
- [Projektnoter](docs/README.md) samler idéer og tidligere beslutninger.
