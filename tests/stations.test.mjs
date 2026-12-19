import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { readStation } from '../collect/stations.mjs';
import { completeDays } from '../collect/forecast.mjs';
import { places } from '../public/places.mjs';

const avoriaz = places.find(place => place.name === 'Avoriaz');
const date = '2026-12-01';
const checkedAt = date + 'T04:30:00Z';
const forecast = (insee, altitude) => ({
  update_time: date + 'T04:00:00Z',
  properties: { insee, altitude, forecast: [] },
});
const summit = forecast('741913', 2222);

let browser;
test.before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
test.after(() => browser?.close());

async function stationPage(t) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(checkedAt) });
  const page = await browser.newPage();
  t.after(() => page.close());
  page.setDefaultTimeout(2500);
  return page;
}

function slide(altitude, sky) {
  return `<ul class="slider_item multiple">
    <li class="li-ski-station"><span>à ${altitude}m</span></li>
    <li class="day_date">mardi 01 décembre</li>
    <li class="weather-item">
      <div class="h2">Après-midi</div>
      <div class="weather-item__weather-text"><p>${sky}</p></div>
      <p class="wind-speed"><img alt="Vent SO"><strong>20</strong> km/h</p>
      <span class="rafales_speed">45 km/h</span>
    </li>
  </ul>`;
}

function graph(altitude) {
  return `<div id="mf-atmogramme-v3-montagne">
    <button id="msc_7D" onclick="document.querySelector('section').hidden = false">7 jours</button>
    <div class="time_picker_list"><div class="day"><div class="period_item">Maintenant</div></div></div>
    <section class="atmogramme-container" hidden>
      ${slide(2222, 'Neige')}
      ${slide(altitude, 'Éclaircies')}
      <ul class="time_picker_list"><li class="period_item active">
        <div class="period upper">mardi 1</div>
        <div class="day_weather_icon"><img alt="Nuageux"></div>
        <p class="weather_temp"><span class="min">-4°</span> / <span class="max">0°</span></p>
        <p class="wind"><img alt="Vent Variable"><strong>0</strong> km/h</p>
      </li></ul>
    </section>
  </div>`;
}

test('Avoriaz suit l’altitude publiée même si le sommet est affiché en premier', async t => {
  const page = await stationPage(t);
  for (const [altitude, label] of [[1800, '1800'], [1806, '1 806 '], [1812, '1812']]) {
    await page.setContent(graph(label));
    const station = forecast('741911', altitude);
    const result = await readStation(page, avoriaz, [date], {
      id: '741911', summaries: [summit, station], hourly: [summit, forecast('741911', 2222), station],
    });
    assert.equal(result.altitude, altitude);
    assert.equal(result.source, station);
    assert.equal(result.details, station);
    assert.deepEqual(result.days, [{
      date, min: -4, max: 0, sky: 'Nuageux',
      wind: { speed: 0, gust: null, direction: 'Variable' },
      morning: null,
      afternoon: { sky: 'Éclaircies', wind: { speed: 20, direction: 'SO', gust: 45 }, lpn: null },
    }]);
  }
});

test('refuse une autre fiche, le sommet seul, une altitude invalide et une édition périmée', async t => {
  const page = await stationPage(t);
  await page.setContent(graph('1806'));
  const read = (id, reply) => readStation(page, avoriaz, [date], { id, summaries: [reply], hourly: [summit] });
  await assert.rejects(read('741913', summit), /Identifiant/);
  await assert.rejects(read('741911', summit), /Aucune édition/);
  await assert.rejects(read('741911', forecast('741911', null)), /Aucune édition/);
  await assert.rejects(read('741911', { ...forecast('741911', 1806), update_time: '2026-11-29T04:00Z' }), /Aucune édition/);
});

test('un graphique absent ne fait perdre ni la synthèse ni les heures de la station', async t => {
  const page = await stationPage(t);
  page.setDefaultTimeout(150);
  const station = forecast('741911', 1806);
  station.properties.daily_forecast = [{
    time: date + 'T00:00Z', T_min: -2.3, T_max: 0, daily_weather_description: 'Neige',
    daily_wind_speed: 4, daily_wind_speed_gust: 13, daily_wind_icon: 'SO',
  }];
  const hourly = forecast('741911', 1806);
  hourly.properties.forecast = [{ time: date + 'T06:00Z', T: -2, weather_description: 'Neige', rain_snow_limit: 1350 }];
  const { days, source, details } = await readStation(page, avoriaz, [date], {
    id: '741911', summaries: [station], hourly: [summit, hourly],
  });
  const [day] = completeDays(days, source, null, checkedAt, details);
  assert.deepEqual([day.min, day.max, day.sky], [-2, 0, 'Neige']);
  assert.deepEqual(day.wind, { speed: 15, gust: 45, direction: 'SO' });
  assert.equal(day.hours['07'].temperature, -2);
  assert.equal(day.hours['07'].lpn, 1350);
  assert.equal(day.hours['10'], null);
});

test('une réponse horaire suffit si les synthèses ne permettent pas de vérifier la station', async t => {
  const page = await stationPage(t);
  await page.setContent(graph('2222'));
  const hourly = forecast('741911', 1806);
  hourly.properties.forecast = [{ time: date + 'T09:00Z', T: 2, weather_description: 'Pluie' }];
  const { days, source, details, altitude } = await readStation(page, avoriaz, [date], {
    id: '741911', summaries: [summit, forecast('741911', null)], hourly: [summit, hourly],
  });
  assert.equal(altitude, 1806);
  const [day] = completeDays(days, source, null, checkedAt, details);
  assert.equal(day.sky, undefined);
  assert.equal(day.hours['10'].temperature, 2);
});
