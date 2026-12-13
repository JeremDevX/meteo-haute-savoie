import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchVigilance } from '../public/vigilance.mjs';

const begin = '2026-12-13T15:00:00Z';
const evening = '2026-12-13T18:00:00Z';
const night = '2026-12-13T23:00:00Z';
const end = '2026-12-14T23:00:00Z';

function hazard(id, peak, ...slots) {
  return {
    phenomenon_id: id, phenomenon_max_color_id: peak,
    timelaps_items: slots.map(([begin_time, end_time, color_id]) => ({ begin_time, end_time, color_id })),
  };
}

function period(start, stop, hazards, department = '74') {
  const max_color_id = Math.max(...hazards.map(h => h.phenomenon_max_color_id));
  return {
    begin_validity_time: start, end_validity_time: stop,
    timelaps: { domain_ids: [
      { domain_id: 'FRA', max_color_id: 4 },
      { domain_id: department, max_color_id, phenomenon_items: hazards },
    ] },
  };
}

function serve(t, periods, { date = '2026/12/13', folder = '150009', bulletin } = {}) {
  const base = 'https://files.data.gouv.fr/meteofrance/data/vigilance/metropole/' + date + '/';
  const shared = { domain_id: 'FRA', update_time: periods[0].begin_validity_time };
  const product = { ...shared, type_cdp: 'cdp_carte_externe', periods };
  const prefix = base + folder + '/';
  const routes = new Map([
    [base, `<a href="/${date}/${folder}/">carte</a><a href="/${date}/190000/">texte seul</a>`],
    [prefix + 'CDP_CARTE_EXTERNE.json', JSON.stringify({ product })],
  ]);
  if (bulletin) {
    const text = { ...shared, type_cdp: 'cdp_textes', text_bloc_items: bulletin };
    routes.set(base + '190000/CDP_TEXTES_VIGILANCE.json', JSON.stringify({ product: text }));
  }
  return t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.cache, 'no-store');
    options.signal.throwIfAborted();
    if (routes.has(url)) return new Response(routes.get(url));
    if (url.endsWith('/')) return new Response('<h1>No Files Available for Listing</h1>');
    return new Response('', { status: 404 });
  });
}

test('distingue maximum du jour et créneau en cours, même au changement de niveau', async t => {
  serve(t, [
    period(begin, night, [hazard('5', 3, [begin, evening, 1], [evening, night, 3])]),
    period(night, end, [hazard('5', 2, [night, end, 2])]),
  ]);
  const earlier = await fetchVigilance({ now: new Date('2026-12-13T17:59:59Z') });
  assert.equal(earlier.level, 1);
  assert.equal(earlier.dayLevel, 3);
  assert.deepEqual(earlier.alerts.map(a => [a.name, a.start, a.end, a.level]), [
    ['Neige-verglas', evening, night, 3], ['Neige-verglas', night, end, 2],
  ]);
  const active = await fetchVigilance({ now: new Date(evening) });
  assert.equal(active.level, 3);
  const next = await fetchVigilance({ now: new Date(night) });
  assert.equal(next.level, 2);
  assert.equal(next.alerts.length, 1);
});

test('J1 de la veille couvre la nuit avant 6 h, même après minuit UTC', async t => {
  const network = serve(t, [
    period(begin, night, [hazard('8', 2, [begin, night, 2])]),
    period(night, end, [hazard('8', 2, [night, end, 2])]),
  ]);
  const map = await fetchVigilance({ now: new Date('2026-12-14T03:00:00Z') });
  assert.match(network.mock.calls[0].arguments[0], /2026\/12\/14\/$/);
  assert.match(network.mock.calls[1].arguments[0], /2026\/12\/13\/$/);
  assert.equal(map.level, 2);
  assert.equal(map.issuedAt, begin);
  assert.equal(map.validUntil, end);
  assert.equal(map.alerts.length, 1);
  assert.equal(map.alerts[0].name, 'Avalanches');
  assert.equal(map.alerts[0].start, begin);
  assert.equal(map.alerts[0].end, end);
  assert.ok(map.alerts[0].advice.length);
  await assert.rejects(fetchVigilance({ now: new Date('2026-12-14T05:30:00Z') }));
});

test('respecte le passage à l’heure d’été et refuse une carte dépassée à 6 h 15 locales', async t => {
  const start = '2026-03-28T15:00:00Z';
  const midnight = '2026-03-28T23:00:00Z';
  const stop = '2026-03-29T22:00:00Z';
  serve(t, [
    period(start, midnight, [hazard('1', 1, [start, midnight, 1])]),
    period(midnight, stop, [hazard('1', 1, [midnight, stop, 1])]),
  ], { date: '2026/03/28' });
  const map = await fetchVigilance({ now: new Date('2026-03-29T03:59:59Z') });
  assert.equal(map.level, 1);
  assert.deepEqual(map.alerts, []);
  await assert.rejects(fetchVigilance({ now: new Date('2026-03-29T04:15:00Z') }));
});

test('la carte précise la couleur des crues sans leur attribuer de créneau horaire', async t => {
  serve(t, [period(begin, night, [hazard('4', 2)])]);
  const map = await fetchVigilance({ now: new Date(evening) });
  assert.equal(map.level, 2);
  assert.equal(map.alerts[0].name, 'Crues');
  assert.equal(map.alerts[0].timingKnown, false);
});

test('retient le suivi du 74 pour le seul risque en cause, y compris si le texte est plus récent', async t => {
  const item = (code, text) => ({
    hazard_code: code,
    term_items: [{
      risk_code: '3', start_time: begin, end_time: night,
      subdivision_text: [{ bold_text: 'Secteur', text: [text] }],
    }],
  });
  const block = id => ({
    domain_id: id, bloc_id: 'BULLETIN_DEPARTEMENTAL',
    bloc_items: [{ id: 'DEP_SUIVI', text_items: [item('2', 'autre risque'), item('3', id)] }],
  });
  serve(t, [period(begin, night, [hazard('3', 3, [begin, night, 3])])], {
    bulletin: [block('73'), block('74')],
  });
  const map = await fetchVigilance({ now: new Date('2026-12-13T20:00:00Z') });
  assert.deepEqual(map.alerts[0].bulletin, ['Secteur 74']);
});

test('ne transforme pas une carte incomplète en vigilance verte', async t => {
  serve(t, [period(begin, night, [hazard('8', 2, [evening, night, 2])])]);
  await assert.rejects(fetchVigilance({ now: new Date('2026-12-13T17:00:00Z') }));
});

test('ne reprend pas le niveau national ni celui du département voisin si le 74 manque', async t => {
  serve(t, [period(begin, night, [hazard('1', 1, [begin, night, 1])], '73')]);
  await assert.rejects(fetchVigilance({ now: new Date(evening) }));
});
