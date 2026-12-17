# AgentIsland og eksamensprojektet

Projekterne har hver sin kode, dokumentation, testpakke og lokale `.env`. De deler Git-historik. Brug Node.js 24 til begge projekter.

| Fra roden | Funktion |
| --- | --- |
| `npm.cmd run dev` eller `npm.cmd start` | Start [øen](island/README.md) på http://localhost:4173 |
| `npm.cmd run runner` | Start [eksamensprojektets runner](eksamensprojekt/README.md) på port 4174 som standard |
| `npm.cmd test` | Test begge projekter |
| `npm.cmd run build` | Byg øen til `dist/server/index.js` for Sites |

Du kan også køre kommandoerne for hvert projekt fra dets mappe. Så gælder `npm.cmd test` kun det projekt, og øens build havner i `island/dist/server/`. Sites bruger fortsat `.openai/hosting.json` i roden.

Efter en frisk kloning skal du kopiere `.env.example` til `.env` i de projektmapper, du bruger. Øens n8n-webhook sender beskeder om job på øen. Eksamensprojektets n8n-workflows styrer GitHub-opgaver. Hvis begge projekter bruger samme Ollama-server, skal du angive dens adresse begge steder.