import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const minute = 60_000;
const environment = 'meteo-horaire';

// Les déclenchements cron peuvent arriver en retard, ou en groupe. Seule
// une minuterie absente ou bloquée justifie de réamorcer le cycle.
export function plan({ now, event, rules, clocks, pages }) {
  const age = run => now - Date.parse(run.created_at);
  const waiting = clocks.some(run =>
    (run.status === 'waiting' || run.timerPending) && age(run) < 70 * minute);
  const configured = rules.some(rule => rule.type === 'wait_timer' && rule.wait_timer === 60);
  const busy = pages.some(run => run.status !== 'completed' && age(run) < 25 * minute);
  const previous = pages.find(run => run.conclusion === 'success');
  const elapsed = previous ? age(previous) : Infinity;
  // Le push déclenche déjà pages.yml. Un clic proche de l'échéance évite un doublon.
  // Le cron peut aussi rattraper une collecte qui a échoué.
  const automatic = previous?.actor?.login === 'github-actions[bot]';
  const due = waiting ? 75 : event === 'workflow_dispatch' && !automatic ? 5 : 55;
  return {
    arm: configured && !waiting,
    collect: event !== 'push' && !busy && elapsed >= due * minute,
    configured, waiting,
  };
}

async function main() {
  const { GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_EVENT_NAME, GITHUB_OUTPUT } = process.env;
  async function get(path, optional = false) {
    const response = await fetch('https://api.github.com/repos/' + GITHUB_REPOSITORY + '/' + path, {
      headers: { Authorization: 'Bearer ' + GITHUB_TOKEN, 'X-GitHub-Api-Version': '2026-03-10' },
      redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    if (optional && response.status === 404) return {};
    if (!response.ok) throw new Error(path + ' HTTP ' + response.status);
    return response.json();
  }
  const runs = file => get('actions/workflows/' + file + '/runs?branch=main&per_page=30');
  const [settings, clocks, pages] = await Promise.all([
    get('environments/' + environment, true), runs('horloge.yml'), runs('pages.yml'),
  ]);
  // Pendant que le premier job se termine, GitHub peut encore annoncer
  // « in_progress » alors que la minuterie est déjà en attente.
  const others = clocks.workflow_runs.filter(run => String(run.id) !== process.env.GITHUB_RUN_ID);
  for (const run of others.filter(r => r.status === 'in_progress')) {
    const pending = await get('actions/runs/' + run.id + '/pending_deployments');
    run.timerPending = pending.some(item => item.environment.name === environment && item.wait_timer === 60);
  }
  const decision = plan({
    now: Date.now(), event: GITHUB_EVENT_NAME, rules: settings.protection_rules ?? [],
    clocks: others, pages: pages.workflow_runs,
  });
  if (!decision.configured) {
    console.log('::warning::Minuterie de 60 minutes absente dans ' + environment + '. Seul le cron de secours reste actif.');
  }
  console.log(decision);
  appendFileSync(GITHUB_OUTPUT, [
    'arm=' + decision.arm, 'collect=' + decision.collect,
    'start=' + Math.floor(Date.now() / 1000), '',
  ].join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
