import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { places } from '../public/places.mjs';

const site = 'https://meteo.test/meteo-haute-savoie/';
const api = 'https://api.github.com/repos/JeremDevX/meteo-haute-savoie/actions/';
const token = 'jeton-fictif-74';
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
  const state = { data: bulletin('10', '03'), status: 200, conclusion: 'success', posts: [], reads: 0 };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.text().includes(token)) errors.push('Jeton dans la console'); });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.context().route('**/*', route => {
    const req = route.request();
    const url = req.url();
    const auth = req.headers().authorization;
    if (url.includes(token) || (auth && !url.startsWith(api))) errors.push('Fuite du jeton');
    if (req.method() === 'POST') state.posts.push(req);
    if (url === api + 'workflows/pages.yml/dispatches') {
      return route.fulfill({ status: state.status, json: { workflow_run_id: 12 } });
    }
    if (url === api + 'runs/12' && req.method() === 'GET') {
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

async function authorize(page) {
  await page.click('#refresh');
  await page.fill('#github-token', token);
  await page.click('#dispatch');
}

test('relecture sur mobile et vérification périodique sans lancer GitHub Actions', async t => {
  const { page, state } = await openSite(t, { width: 375, height: 720 });
  await page.click('#refresh');
  await page.click('#reread');
  await page.getByText(/Le bulletin est inchangé/).waitFor();
  assert.equal(state.reads, 2);
  state.data = bulletin('11', '14');
  await page.clock.fastForward(31 * 60_000);
  await page.locator('#checked').filter({ hasText: '11:14:00' }).waitFor();
  assert.equal(state.posts.length, 0);
});

test('attend la publication exacte, réutilise le jeton en mémoire et permet de l’oublier', async t => {
  const { page, state } = await openSite(t);
  state.data = bulletin('11', '14');
  const [unrelated] = await Promise.all([
    page.waitForResponse(r => r.url().startsWith(site + 'bulletin.json')),
    authorize(page),
  ]);
  await unrelated.finished();
  await page.getByText(/Publication du bulletin en cours/).waitFor();
  assert.ok(await page.isDisabled('#refresh'));
  await page.locator('#refresh').evaluate(button => button.click());
  assert.equal(state.posts.length, 1);
  const [request] = state.posts;
  assert.equal(request.url(), api + 'workflows/pages.yml/dispatches');
  assert.equal(await request.headerValue('authorization'), 'Bearer ' + token);
  assert.equal(await request.headerValue('x-github-api-version'), '2026-03-10');
  assert.equal(await request.headerValue('referer'), null);
  assert.deepEqual(request.postDataJSON(), { ref: 'main' });
  assert.equal(await page.inputValue('#github-token'), '');
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]), [0, 0, '']);

  state.data = bulletin('12', '15');
  await page.clock.fastForward(6000);
  await page.getByText(/Nouveau bulletin publié/).waitFor();
  assert.match(await page.innerText('#checked'), /11:15:00/);
  await Promise.all([
    page.waitForResponse(r => r.url().startsWith(site + 'bulletin.json')),
    page.clock.fastForward(31 * 60_000),
  ]);
  await page.locator('#copy:enabled').waitFor();
  assert.equal(state.posts.length, 1);

  state.conclusion = 'failure';
  await page.click('#refresh');
  await page.getByText(/La collecte a échoué/).waitFor();
  assert.equal(state.posts.length, 2);
  assert.equal(await state.posts[1].headerValue('authorization'), 'Bearer ' + token);
  assert.match(await page.innerText('#checked'), /11:15:00/);
  await page.click('#forget-token');
  await page.click('#refresh');
  await page.locator('#refresh-dialog[open]').waitFor();
  assert.equal(state.posts.length, 2);
});

test('un refus GitHub réactive le bouton et ne conserve pas le jeton', async t => {
  const { page, state } = await openSite(t);
  state.status = 401;
  await authorize(page);
  await page.getByText(/Jeton refusé/).waitFor();
  assert.ok(await page.isEnabled('#refresh'));
  assert.equal(await page.inputValue('#github-token'), '');
  await page.click('#refresh');
  await page.locator('#refresh-dialog[open]').waitFor();
  assert.equal(state.posts.length, 1);
});

test('interrompt le suivi sans publier de faux succès ni relancer la collecte', async t => {
  const { page, state } = await openSite(t);
  state.conclusion = null;
  const [pending] = await Promise.all([
    page.waitForResponse(api + 'runs/12'),
    authorize(page),
  ]);
  await pending.finished();
  await page.getByText('Collecte en cours…').waitFor();
  await page.clock.fastForward(23 * 60_000);
  await page.getByText(/Suivi interrompu/).waitFor();
  assert.ok(await page.isEnabled('#refresh'));
  assert.equal(state.posts.length, 1);
});
