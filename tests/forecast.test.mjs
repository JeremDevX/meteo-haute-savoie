import assert from 'node:assert/strict';
import test from 'node:test';
import { datesFrom, places } from '../public/places.mjs';
import { completeDays } from '../collect/forecast.mjs';

test('les dates suivent Paris, y compris au changement d’année et au passage à l’heure d’été', () => {
  assert.deepEqual(datesFrom('2026-12-31T23:01Z'), ['2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(datesFrom('2026-03-28T23:30Z'), ['2026-03-29', '2026-03-30', '2026-03-31']);
  assert.equal(new Set(places.map(p => p.url)).size, 15);
});

test('le rendu du matin prime et la limite pluie-neige est associée au bon créneau', () => {
  const date = '2026-12-14';
  const days = [{ date, wind: { direction: '180' }, morning: { sky: 'Neige' } }];
  const source = { properties: {
    daily_forecast: [{ time: date + 'T00:00Z', daily_wind_icon: 'SSO' }],
    forecast: [
      { time: date + 'T06:00Z', moment_day: 'nuit', rain_snow_limit: 1500 },
      { time: date + 'T12:00Z', moment_day: 'matin', rain_snow_limit: 0, weather_description: 'Nuageux', precipitation_hazard_6h_2: '90' },
      { time: date + 'T18:00Z', moment_day: 'après-midi', rain_snow_limit: 'Non pertinent', weather_description: 'Couvert', precipitation_hazard_6h_2: '≤ 10' },
    ],
  } };
  const [day] = completeDays(days, source, null, date + 'T09:00Z');
  assert.deepEqual(day.morning, { sky: 'Neige', lpn: 0, precipitation: '90' });
  assert.deepEqual(day.afternoon, { sky: 'Couvert', lpn: 'Non pertinent', precipitation: '≤ 10' });
  assert.equal(day.wind.direction, 'SSO');
});

test('le vent lu sur la page reste en points cardinaux sans synthèse structurée', () => {
  const date = '2026-12-14';
  const [day] = completeDays([{ date, wind: { direction: '180' } }], null, null, date + 'T09:00Z');
  assert.equal(day.wind.direction, 'S');
});

test('sans limite ni risque explicites, ne jamais substituer l’isotherme zéro ou une probabilité inventée', () => {
  const date = '2026-12-14';
  const source = { properties: { forecast: [
    { time: date + 'T12:00Z', moment_day: 'matin', iso0: 1850, precipitation_hazard_6h_2: '200' },
  ] } };
  const [day] = completeDays([{ date }], source, null, date + 'T09:00Z');
  assert.equal(day.morning.lpn, null);
  assert.equal(day.morning.precipitation, null);
});

test('les créneaux retirés ne sont conservés que pour le même jour avec leur horodatage initial', () => {
  const date = '2026-12-14';
  const prior = { checkedAt: date + 'T08:00Z', days: [{ date, morning: { sky: 'Brouillard' } }] };
  const [first] = completeDays([{ date }], null, prior, date + 'T14:00Z');
  const [later] = completeDays([{ date }], null, { checkedAt: date + 'T14:00Z', days: [first] }, date + 'T20:00Z');
  assert.deepEqual(later.morning, { sky: 'Brouillard', savedAt: prior.checkedAt });
  assert.equal(later.afternoon, null);
  const [next] = completeDays([{ date: '2026-12-15' }], null, prior, date + 'T23:30Z');
  assert.equal(next.morning, null);
});
