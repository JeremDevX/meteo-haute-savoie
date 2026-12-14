import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { places } from '../public/places.mjs';

const site = 'https://meteo.test/meteo-haute-savoie/';
const api = 'https://api.github.com/repos/JeremDevX/meteo-haute-savoie/actions/';
const endpoint = 'https://185.98.136.249/meteo74/actualiser';
let browser;
test.before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
test.after(() => browser?.close());

function bulletin(runId, minute) {
  const checkedAt = '2026-02-01T10:' + minute + ':00Z';
  return {
    runId, checkedAt,
    rows: places.map(({ name }) => ({
      name, checkedAt,
      days: ['2026-02-01', '2026-02-02'].map(date => ({ date, min: 2, max: 7, sky: 'Pluie' })),
    })),
  };
}

// Le vrai site tourne dans Chrome. Toutes les requêtes sont interceptées, y compris les POST.
async function openSite(t, viewport) {
  const page = await browser.newPage({ viewport, serviceWorkers: 'block' });
  page.setDefaultTimeout(9000);
  await page.clock.install({ time: new Date('2026-02-01T10:15:00Z') });
  const state = { data: bulletin('10', '03'), status: 202, result: { state: 'started', runId: '12' },
    conclusion: null, posts: [], reads: 0, checks: 0 };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.context().route('**/*', route => {
    const req = route.request();
    const url = req.url();
    if (req.headers().authorization) errors.push('Authentification inattendue');
    if (req.method() === 'POST') state.posts.push(req);
    if (url === endpoint) {
      return route.fulfill({ status: state.status, json: state.result });
    }
    if (url === api + 'runs/12' && req.method() === 'GET') {
      state.checks++;
      const status = state.conclusion ? 'completed' : 'in_progress';
      return route.fulfill({ json: { id: 12, status, conclusion: state.conclusion } });
    }
    if (url.startsWith(site)) {
      const file = url.slice(site.length).split('?')[0] || 'index.html';
      if (file === 'bulletin.json') {
        state.reads++;
        return route.fulfill({ json: state.data });
      }
      const path = fileURLToPath(new URL('../public/' + file, import.meta.url));
      return route.fulfill({ path, contentType: file.endsWith('.mjs') ? 'text/javascript' : undefined });
    }
    // Une vigilance indisponible ne doit pas bloquer les collectes.
    return route.fulfill({ status: 404 });
  });
  await page.goto(site);
  await page.locator('#copy:enabled').waitFor();
  return { page, state };
}

test('ouverture et vérification périodique sans lancer GitHub Actions', async t => {
  const { page, state } = await openSite(t);
  state.data = bulletin('11', '14');
  await page.clock.fastForward(31 * 60_000);
  await page.locator('#checked').filter({ hasText: '11:14:00' }).waitFor();
  assert.equal(state.posts.length, 0);
});

async function start(page) {
  const [unrelated] = await Promise.all([
    page.waitForResponse(r => r.url().startsWith(site + 'bulletin.json')),
    page.click('#refresh'),
  ]);
  await unrelated.finished();
  await page.locator('#run-link').waitFor();
}

test('un clic sur mobile attend la publication exacte, sans secret ni deuxième demande', async t => {
  const { page, state } = await openSite(t, { width: 375, height: 720 });
  state.data = bulletin('11', '14');
  await start(page);
  await page.getByText(/Collecte en cours/).waitFor();
  assert.ok(await page.isDisabled('#refresh'));
  assert.match(await page.innerText('#checked'), /11:03:00/);
  assert.equal(await page.getAttribute('#run-link', 'href'), 'https://github.com/JeremDevX/meteo-haute-savoie/actions/runs/12');
  await page.locator('#refresh').evaluate(button => button.click());
  assert.equal(state.posts.length, 1);
  const [request] = state.posts;
  assert.equal(request.url(), endpoint);
  assert.equal(await request.headerValue('authorization'), null);
  assert.equal(await request.headerValue('referer'), null);
  assert.equal(await request.headerValue('cookie'), null);
  assert.equal(request.postData(), null);
  assert.equal(await page.locator('dialog, input[type="password"]').count(), 0);

  state.data = bulletin('12', '15');
  await page.clock.fastForward(6000);
  await page.getByText(/Nouveau bulletin publié/).waitFor();
  assert.match(await page.innerText('#checked'), /11:15:00/);
  assert.ok(await page.isEnabled('#refresh'));
  assert.equal(state.posts.length, 1);
  assert.equal(state.checks, 0);
});

test('une collecte récente est relue immédiatement, sans annoncer une nouvelle collecte', async t => {
  const { page, state } = await openSite(t);
  state.status = 200;
  state.result.state = 'recent';
  state.data = bulletin('12', '14');
  await page.focus('#refresh');
  await page.keyboard.press('Enter');
  await page.getByText(/Bulletin de moins de cinq minutes/).waitFor();
  assert.match(await page.innerText('#checked'), /11:14:00/);
  assert.equal(state.reads, 2);
  assert.equal(state.checks, 0);
});

test('une collecte existante en échec ne remplace pas le bulletin affiché', async t => {
  const { page, state } = await openSite(t);
  state.status = 200;
  state.result.state = 'running';
  state.conclusion = 'failure';
  await start(page);
  await page.getByText(/déjà en cours/).waitFor();
  await page.clock.fastForward(121_000);
  await page.getByText(/La collecte a échoué/).waitFor();
  assert.equal(state.posts.length, 1);
  assert.equal(state.checks, 1);
  assert.match(await page.innerText('#checked'), /11:03:00/);
  assert.ok(await page.isEnabled('#refresh'));
});

test('limitation, indisponibilité et réponse invalide ne relancent jamais le POST', async t => {
  const { page, state } = await openSite(t);
  state.result.runId = '../';
  for (const [status, message] of [[429, /Demande trop récente/], [503, /Service d’actualisation indisponible/], [200, /Réponse de collecte invalide/]]) {
    state.status = status;
    await page.click('#refresh');
    await page.getByText(message).waitFor();
    assert.ok(await page.isEnabled('#refresh'));
    assert.ok(await page.isHidden('#run-link'));
  }
  assert.equal(state.posts.length, 3);
  assert.equal(state.reads, 1);
});

test('interrompt le suivi sans publier de faux succès ni relancer la collecte', async t => {
  const { page, state } = await openSite(t);
  await start(page);
  await page.getByText(/Collecte en cours/).waitFor();
  await page.clock.fastForward(23 * 60_000);
  await page.getByText(/Suivi interrompu/).waitFor();
  assert.ok(await page.isEnabled('#refresh'));
  assert.equal(state.posts.length, 1);
});

test('la politique du site autorise aussi le stockage des cartes vers lequel data.gouv.fr redirige', async t => {
  const { page } = await openSite(t);
  const target = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/data/vigilance/metropole/CDP_CARTE_EXTERNE.json';
  // Le 404 simulé prouve que le navigateur a laissé partir la requête.
  assert.equal(await page.evaluate(async url => (await fetch(url)).status, target), 404);
});
