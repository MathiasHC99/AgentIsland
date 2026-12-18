# AgentIsland og eksamensprojektet

Repositoryet indeholder to selvstændige projekter. De deler Git-historik, men har hver sin opsætning og hver sin `.env`.

| Projekt | Hvad kan du gøre? |
| --- | --- |
| [Eksamensprojektet](eksamensprojekt/README.md) | Følg en opgave fra GitHub Issue til testet kodeforslag og manuel gennemgang. |
| [AgentIsland](island/README.md) | Udforsk en ø i browseren, og giv opgaver til et AI-team. |

AgentIsland er endnu ikke brugerflade for eksamensprojektet. Opgaver i softwarefabrikken styres i GitHub.

## Kom i gang

Brug Node.js 24. Kommandoerne her køres fra roden i PowerShell.

- **Softwarefabrikken** · Følg [opsætningen af runneren](eksamensprojekt/src/runner/README.md) og [importen i n8n](eksamensprojekt/n8n/README.md).
- **Øen** · Kør `npm.cmd run dev`, og åbn [localhost:4173](http://localhost:4173).
- **Begge testsuiter** · Kør `npm.cmd test`. Docker skal være startet til de isolerede kontroller.
- **Byg øen til Sites** · Kør `npm.cmd run build`. Resultatet ligger i `dist/server/`.
