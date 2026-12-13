import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { readStation } from '../collect/stations.mjs';

const avoriaz = {
  name: 'Avoriaz',
  altitude: 1800,
  url: 'https://meteofrance.com/meteo-montagne/avoriaz/741911',
};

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

test('Avoriaz utilise la fiche à 1 800 m même quand le sommet est affiché en premier', async t => {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(2500);
  await page.setContent(`<div id="mf-atmogramme-v3-montagne">
    <button id="msc_7D" onclick="document.querySelector('section').hidden = false">7 jours</button>
    <div class="time_picker_list"><div class="day"><div class="period_item">Maintenant</div></div></div>
    <section class="atmogramme-container" hidden>
      ${slide(2460, 'Neige')}
      ${slide(1800, 'Éclaircies')}
      <ul class="time_picker_list"><li class="period_item active">
        <div class="period upper">mardi 1</div>
        <div class="day_weather_icon"><img alt="Nuageux"></div>
        <p class="weather_temp"><span class="min">-4°</span> / <span class="max">0°</span></p>
        <p class="wind"><img alt="Vent Variable"><strong>0</strong> km/h</p>
      </li></ul>
    </section>
  </div>`);
  assert.deepEqual(await readStation(page, avoriaz, ['2026-12-01']), [{
    date: '2026-12-01', min: -4, max: 0, sky: 'Nuageux',
    wind: { speed: 0, gust: null, direction: 'Variable' },
    morning: null,
    afternoon: { sky: 'Éclaircies', wind: { speed: 20, direction: 'SO', gust: 45 }, lpn: null },
  }]);
});

test('refuse les données du sommet pour la station', async () => {
  const summit = { properties: { altitude: 2460, insee: '741913' } };
  await assert.rejects(readStation(null, avoriaz, ['2026-12-01'], summit), /altitude incorrecte/);
});
