import { setTimeout as delay } from 'node:timers/promises';
import { createRunner } from './server.mjs';

for (const name of ['GITHUB_TOKEN', 'GITHUB_OWNER', 'GITHUB_REPO']) {
  if (!process.env[name]?.trim()) throw new Error('Set ' + name + ' in .env');
}
const port = Number(process.env.RUNNER_PORT || 4174);
const runner = createRunner({
  env: process.env,
  async agent() {
    await delay(1000);
    return { status: 'done', message: 'Simulation only. No code or branch was changed.' };
  },
});
runner.listen(port, '127.0.0.1', () => {
  console.log('Simulated runner listening on http://127.0.0.1:' + port);
});
