import { time } from './table.mjs';

const repo = 'JeremDevX/meteo-haute-savoie';
const api = 'https://api.github.com/repos/' + repo + '/actions/';
const $ = selector => document.querySelector(selector);
const wait = () => new Promise(resolve => setTimeout(resolve, 5000));

// Seuls les messages écrits ici peuvent être affichés. Les erreurs réseau ou
// les corps de réponse ne doivent jamais reprendre des données d’authentification.
class Feedback extends Error {}

export function enableRefresh({ refresh, loadForecast, latest }) {
  const button = $('#refresh');
  const dialog = $('#refresh-dialog');
  const input = $('#github-token');
  const forget = $('#forget-token');
  const link = $('#run-link');
  let token = '';
  let tracking;

  function report(message, state = 'pending') {
    $('#refresh-report').hidden = false;
    $('#refresh-report').dataset.state = state;
    $('#refresh-status').textContent = message;
  }

  function authorize(value) {
    token = value;
    input.value = '';
    forget.hidden = !token;
    button.ariaHasPopup = token ? 'false' : 'dialog';
    button.title = token ? 'Lancer une nouvelle collecte' : 'Relire le bulletin ou lancer une collecte';
  }

  async function github(path, signal, body) {
    signal.throwIfAborted();
    const response = await fetch(api + path, {
      method: body ? 'POST' : 'GET', body,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2026-03-10',
        ...(body && { 'Content-Type': 'application/json' }),
      },
      redirect: 'error', referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    // L’API peut ne pas encore voir l’exécution qui vient d’être créée.
    // Seules les lectures sont réessayées. Répéter le POST lancerait une deuxième collecte.
    if (!body && (response.status === 404 || response.status >= 500)) return null;
    if ([401, 403, 404].includes(response.status)) {
      authorize('');
      if (response.status === 401) throw new Feedback('Jeton refusé par GitHub. Vérifiez sa validité.');
      throw new Feedback('Accès refusé ou workflow introuvable. Vérifiez le dépôt et le droit d’écriture sur Actions.');
    }
    if (response.status === 429) throw new Feedback('Limite GitHub atteinte. Réessayez plus tard.');
    if (!response.ok) throw new Feedback('GitHub a renvoyé une erreur HTTP ' + response.status + '. Vérifiez le suivi des collectes.');
    if (response.status === 204) throw new Feedback('Demande acceptée sans identifiant. Consultez le suivi sur GitHub.');
    return response.json();
  }

  async function collect(signal) {
    report('Demande envoyée à GitHub…');
    const run = await github('workflows/pages.yml/dispatches', signal, JSON.stringify({ ref: 'main' }));
    const id = String(run.workflow_run_id);
    if (!/^[1-9]\d*$/.test(id)) throw new Feedback('Identifiant de collecte absent. Vérifiez le suivi sur GitHub.');
    link.href = 'https://github.com/' + repo + '/actions/runs/' + id;
    link.hidden = false;
    report('Collecte en cours…');
    const deadline = Date.now() + 22 * 60000;
    let missing = 0;
    while (true) {
      if (Date.now() >= deadline) throw new Feedback('Suivi interrompu après 22 minutes. Vérifiez la collecte sur GitHub.');
      const state = await github('runs/' + id, signal);
      missing = state ? 0 : missing + 1;
      if (missing > 3) throw new Feedback('Suivi de la collecte indisponible. Consultez GitHub Actions.');
      if (state?.status === 'completed') {
        if (state.conclusion !== 'success') throw new Feedback('La collecte a échoué ou a été annulée. Consultez le suivi sur GitHub.');
        break;
      }
      await wait();
    }

    // Le déploiement peut avoir réussi alors que Pages sert encore l’ancien fichier.
    report('Publication du bulletin en cours…');
    const until = Date.now() + 120000;
    while (Date.now() < until) {
      signal.throwIfAborted();
      const bulletin = await loadForecast().catch(() => null);
      signal.throwIfAborted();
      if (String(bulletin?.runId) === id) {
        await refresh(bulletin);
        signal.throwIfAborted();
        report('Nouveau bulletin publié. Collecte à ' + time(bulletin.checkedAt) + '.', 'success');
        return;
      }
      await wait();
    }
    throw new Feedback('Collecte terminée. La nouvelle publication n’a pas pu être confirmée sur le site.');
  }

  async function start(dispatch) {
    if (button.disabled) return;
    button.disabled = true;
    link.hidden = true;
    const controller = new AbortController();
    tracking = controller;
    try {
      if (dispatch) return await collect(controller.signal);
      const previous = latest()?.checkedAt;
      report('Lecture du bulletin…');
      const bulletin = await refresh();
      controller.signal.throwIfAborted();
      if (!bulletin) throw new Feedback('Aucun bulletin récent disponible.');
      const result = previous === bulletin.checkedAt ? 'Le bulletin est inchangé.' : 'Bulletin mis à jour.';
      report(result + ' Consultation à ' + time(Date.now()) + '.', 'success');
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
  }

  button.addEventListener('click', () => token ? start(true) : dialog.showModal());
  $('#close-refresh').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { input.value = ''; });
  $('#reread').addEventListener('click', () => {
    dialog.close();
    start(false);
  });
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    if (button.disabled || !dialog.open || !input.value.trim()) return;
    authorize(input.value.trim());
    dialog.close();
    start(true);
  });

  function clear() {
    authorize('');
    tracking?.abort();
    tracking = null;
    button.disabled = false;
    if (dialog.open) dialog.close();
    $('#refresh-report').hidden = true;
  }

  forget.addEventListener('click', clear);
  window.addEventListener('pagehide', clear);
  if (!window.isSecureContext || window.top !== window.self) {
    dialog.querySelector('form').hidden = true;
  }
}
