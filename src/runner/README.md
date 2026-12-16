# Basic B local runner

This first step checks a real GitHub issue and a local Ollama model, then simulates one second of work. A simulated `done` means the handoff worked. The runner does not invoke Codex, generate code, push branches, change labels or open PRs. Keep it separate from production workflows until the real agent is connected.

## Start locally

Use Node.js 20.6 or newer for the launcher's `--env-file` option. From the repository root, add these settings to the ignored `.env` file. Keep existing settings and never commit tokens.

| Setting | Value |
|---|---|
| `GITHUB_OWNER` | GitHub login of the issue author and approver |
| `GITHUB_REPO` | Repository name without the owner |
| `GITHUB_TOKEN` | Token with read access to issues in that repository |
| `RUNNER_TOKEN` | Separate random secret shared only with trusted callers |
| `RUNNER_PORT` | Optional, defaults to 4174 |
| `OLLAMA_BASE_URL` | Optional, defaults to http://127.0.0.1:11434 |

Generate a secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Start Ollama and check available models with `ollama list`. Run `npm.cmd run runner` on Windows or `npm run runner` elsewhere. The HTTP server listens on IPv4 loopback only. Stop it with Ctrl+C.

## Submit and poll

In another PowerShell terminal, use the same runner secret. Replace 5 with an open, approved issue and select an installed model.

```powershell
$url = 'http://127.0.0.1:4174/runs'
$headers = @{ Authorization = 'Bearer ' + (Read-Host 'Runner token') }
$body = @{ issueNumber = 5; model = 'qwen3.5:4b' } | ConvertTo-Json
$run = Invoke-RestMethod -Method Post -Uri $url -Headers $headers -ContentType 'application/json' -Body $body
$run
Invoke-RestMethod -Uri "$url/$($run.id)" -Headers $headers
```

Both endpoints require the bearer token. Keep it server-side when connecting AgentIsland. Pass the user's selected Ollama tag in `model` for each job.

- `POST /runs` verifies the author, state and approval history directly with GitHub. Basic A uses the owner's account to replace `Approved` with `Building`, so both labels are supported. After verification the server returns HTTP 202 with `id`, `issueNumber`, `model` and `status` without waiting for Ollama or the agent.
- `GET /runs/{id}` returns the current state. Poll through `checking` and `running`. Terminal states are `done`, `question` and `stuck`, with a `message`. The built-in simulation returns `done` after a successful check. Tests also simulate questions and failures.
- The model must be local and support completion and tool calls. An unavailable or incompatible model ends the run as `stuck`. No downloads, model substitution or OpenAI calls occur.
- Each issue and approval event identifies one run. Repeating the request returns HTTP 200 with the same ID, even after completion. A changed model for that approval or a different task while busy returns 409. A new approval event permits a new attempt.
- Invalid input returns 400, invalid authentication 401, ineligible issues 403, unknown runs 404 and GitHub verification failures 502.

Run one process. Its history and duplicate protection last until restart. Run `node --test tests/runner.test.mjs` to test with simulated services and no credentials, or `npm.cmd test` for the whole project.
