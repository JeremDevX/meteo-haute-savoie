import { time } from './table.mjs';

const endpoint = 'https://185.98.136.249/meteo74/actualiser';
const repo = 'JeremDevX/meteo-haute-savoie';
const $ = selector => document.querySelector(selector);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Seuls les messages écrits ici peuvent être affichés. Les erreurs réseau ou
// les corps de réponse ne doivent jamais reprendre des données d’authentification.
class Feedback extends Error {}

async function requestCollection(signal) {
  const response = await fetch(endpoint, {
    method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
  });
  if (response.status === 429) throw new Feedback('Demande trop récente. Réessayez dans cinq minutes.');
  if (![200, 202].includes(response.status)) throw new Feedback('Service d’actualisation indisponible. Réessayez plus tard.');
  const { state, runId } = await response.json();
  if (!['started', 'running', 'recent'].includes(state) || typeof runId !== 'string' || !/^[1-9]\d*$/.test(runId)) {
    throw new Feedback('Réponse de collecte invalide. Consultez le suivi sur GitHub.');
  }
  return { state, runId };
}

async function checkFailure(id, signal) {
  // L’API peut ne pas encore voir l’exécution qui vient d’être créée.
  // Seules les lectures sont réessayées. Répéter le POST lancerait une deuxième collecte.
  const response = await fetch('https://api.github.com/repos/' + repo + '/actions/runs/' + id, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  }).catch(() => null);
  const run = response?.ok ? await response.json().catch(() => null) : null;
  if (run?.status === 'completed' && run.conclusion !== 'success') {
    throw new Feedback('La collecte a échoué ou a été annulée. Consultez le suivi sur GitHub.');
  }
}

export function enableRefresh({ refresh, loadForecast }) {
  const button = $('#refresh');
  const link = $('#run-link');
  let tracking;

  function report(message, state = 'pending') {
    $('#refresh-report').hidden = false;
    $('#refresh-report').dataset.state = state;
    $('#refresh-status').textContent = message;
  }

  async function collect(signal) {
    report('Demande de collecte en cours…');
    const { state, runId } = await requestCollection(signal);
    signal.throwIfAborted();
    link.href = 'https://github.com/' + repo + '/actions/runs/' + runId;
    link.hidden = false;
    report({
      started: 'Collecte en cours… Le tableau se mettra à jour automatiquement.',
      running: 'Une collecte est déjà en cours. En attente de sa publication…',
      recent: 'Collecte de moins de cinq minutes. Lecture du bulletin…',
    }[state]);

    // Le déploiement peut avoir réussi alors que Pages sert encore l’ancien fichier.
    const start = Date.now();
    const checks = [2, 10, 21]; // Limiter les appels à l’API publique de GitHub aux attentes longues.
    while (Date.now() - start < 22 * 60000) {
      signal.throwIfAborted();
      const bulletin = await loadForecast().catch(() => null);
      signal.throwIfAborted();
      if (bulletin?.runId === runId) {
        await refresh(bulletin);
        signal.throwIfAborted();
        const result = state === 'recent' ? 'Bulletin de moins de cinq minutes.' : 'Nouveau bulletin publié.';
        report(result + ' Collecte à ' + time(bulletin.checkedAt) + '.', 'success');
        return;
      }
      const minutes = (Date.now() - start) / 60000;
      if (checks.length && minutes >= checks[0]) {
        checks.shift();
        await checkFailure(runId, signal);
      }
      await wait(minutes < 2 ? 5000 : 15000);
    }
    throw new Feedback('Suivi interrompu après 22 minutes. Publication non confirmée. Vérifiez la collecte sur GitHub.');
  }

  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    link.hidden = true;
    const controller = new AbortController();
    tracking = controller;
    try {
      await collect(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      report(error instanceof Feedback ? error.message
        : 'Vérification impossible. Consultez GitHub Actions avant de relancer une collecte.', 'error');
    } finally {
      if (tracking === controller) {
        tracking = null;
        button.disabled = false;
      }
    }
  });

  window.addEventListener('pagehide', () => {
    tracking?.abort();
    tracking = null;
    button.disabled = false;
    $('#refresh-report').hidden = true;
  });
}
