import test from 'node:test';
import assert from 'node:assert/strict';
import { completeDays, hasUpcomingHours, selectSource } from '../collect/forecast.mjs';
import { datesFrom, hours, mapLink } from '../public/places.mjs';

function bulletin(checkedAt, forecast, previous) {
  const days = datesFrom(checkedAt).map(date => ({ date }));
  completeDays(days, null, previous, checkedAt, { properties: { forecast } });
  return { checkedAt, days };
}

test('les quatre heures locales restent fixes de part et d’autre des changements d’heure', () => {
  assert.deepEqual(hours, ['07', '10', '16', '20']);
  for (const [date, offset] of [
    ['2026-03-28', 1], ['2026-03-29', 2], ['2026-10-24', 2], ['2026-10-25', 1],
  ]) {
    const forecast = Array.from({ length: 24 }, (_, i) => ({
      time: date + 'T' + String(i).padStart(2, '0') + ':00Z', T: i,
    }));
    const [day, tomorrow] = bulletin(date + 'T01:00Z', forecast).days;
    for (const hour of hours) {
      assert.equal(day.hours[hour].temperature, Number(hour) - offset);
      assert.equal(tomorrow.hours[hour], null);
      const stamp = new URL(mapLink(date, hour)).searchParams.get('t');
      assert.equal(new Date(stamp).getUTCHours(), Number(hour) - offset);
    }
  }
});

test('la date et l’heure sont exactes, avec risque horaire, marque de nuit et vent en km/h', () => {
  const [day, tomorrow] = bulletin('2026-12-13T23:10Z', [
    { time: '2026-12-14T06:00Z', T: 0, weather_description: 'Neige', weather_icon: 'i19n',
      wind_speed: 4, wind_icon: 'SO', wind_speed_gust: 11,
      rain_snow_limit: 0, precipitation_hazard_1h_2: '≥ 90', precipitation_hazard_6h_2: '50' },
    { time: '2026-12-14T09:30Z', T: 12 },
    { time: '2026-12-14T09:00', T: 3 },
    { time: '2026-12-15T06:00Z', T: -2.7, weather_icon: 'i2j',
      wind_speed: 0, wind_speed_gust: 0, wind_direction: -1, precipitation_hazard_1h_2: '≤ 10' },
  ]).days;
  assert.deepEqual(day.hours['07'], {
    temperature: 0, sky: 'Neige', night: true, wind: { speed: 15, gust: 40, direction: 'SO' },
    lpn: 0, precipitation: '≥ 90',
  });
  assert.equal(day.hours['10'], null);
  assert.deepEqual(tomorrow.hours['07'], {
    temperature: -3, sky: null, night: false, wind: { speed: 0, gust: null, direction: 'Variable' },
    lpn: null, precipitation: '≤ 10',
  });
});

test('seuls les créneaux passés du jour conservent leur dernière lecture, sans écraser une valeur plus récente', () => {
  const date = '2026-12-14T';
  const first = bulletin(date + '04:30Z', [
    { time: date + '06:00Z', T: 4 }, { time: date + '09:00Z', T: 7 }, { time: date + '15:00Z', T: 8 },
  ]);
  const next = bulletin(date + '09:10Z', [{ time: date + '09:00Z', T: 6 }], first);
  const last = bulletin(date + '11:30Z', [], next);
  const { hours: slots } = last.days[0];
  assert.equal(slots['07'].savedAt, first.checkedAt);
  assert.equal(slots['10'].temperature, 6);
  assert.equal(slots['10'].savedAt, next.checkedAt);
  assert.equal(slots['16'], null);
  assert.equal(bulletin(date + '23:01Z', [], last).days[0].hours['07'], null);
});

test('les anciennes synthèses ne deviennent pas des prévisions horaires', () => {
  const old = {
    checkedAt: '2026-12-14T04:30Z',
    days: [{ date: '2026-12-14', morning: { sky: 'Gris' }, afternoon: { sky: 'Soleil' } }],
  };
  const [day] = bulletin('2026-12-14T21:00Z', [], old).days;
  assert.ok(hours.every(hour => day.hours[hour] === null));
  assert.equal(day.morning.sky, 'Gris');
});

test('réessayer uniquement pour les horaires encore attendus, avec un jour suivant complet', () => {
  const checkedAt = '2026-12-14T08:15Z';
  const forecast = ['2026-12-14', '2026-12-15'].flatMap(date =>
    ['06', '09', '15', '19'].map(hour => ({
      time: date + 'T' + hour + ':00:00+00:00', weather_description: 'Couvert',
    })));
  const { days } = bulletin(checkedAt, forecast.slice(1));
  assert.equal(hasUpcomingHours(days, checkedAt), true);
  assert.equal(hasUpcomingHours(bulletin(checkedAt, forecast.slice(2)).days, checkedAt), false);
  assert.equal(hasUpcomingHours(bulletin(checkedAt, forecast.slice(0, -1)).days, checkedAt), false);
});

test('la réponse horaire doit concerner la bonne station, à la bonne altitude et dans les délais', () => {
  const now = Date.parse('2026-12-14T01:30Z');
  const place = (insee, altitude, update_time = '2026-12-14T01:00Z') =>
    ({ update_time, properties: { insee, altitude, forecast: [] } });
  const replies = [
    place('741913', 2460), place('741911', 2460), place('740142', 1800),
    place('741911', 1800, '2026-12-13T00:00Z'), place('741911', 1800, '2026-12-15T00:00Z'),
  ];
  assert.equal(selectSource(replies, '741911', 1800, now), null);
  const station = place('741911', 1800);
  assert.equal(selectSource([...replies, station], '741911', 1800, now), station);
});
