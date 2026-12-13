import { datesFrom } from '../public/places.mjs';

const periods = { morning: 'matin', afternoon: 'après-midi' };

function addPeriod(displayed, entry) {
  if (!displayed && !entry) return null;
  const limit = entry?.rain_snow_limit;
  const valid = Number.isFinite(limit) && limit >= 0 && limit <= 10000;
  // Le libellé conserve les bornes publiées, par exemple « ≤ 10 ».
  const risk = String(entry?.precipitation_hazard_6h_2 ?? '').trim();
  return {
    ...displayed,
    sky: displayed?.sky || entry?.weather_description || null,
    lpn: valid || limit === 'Non pertinent' ? limit : null,
    precipitation: /^(?:[≤≥]\s*)?(?:100|[0-9]{1,2})$/.test(risk) ? risk : null,
  };
}

// Le site exprime la direction journalière en degrés dans le DOM des villes.
function windDirection(direction, official) {
  if (official) return official;
  if (direction === '-1') return 'Variable';
  if (!direction || !/^\d+$/.test(direction)) return direction || null;
  const points = 'N NNE NE ENE E ESE SE SSE S SSO SO OSO O ONO NO NNO'.split(' ');
  return points[Math.round(Number(direction) / 22.5) % 16];
}

export function completeDays(days, source, previous, checkedAt) {
  const { forecast = [], daily_forecast = [] } = source?.properties ?? {};
  const [today] = datesFrom(checkedAt);
  for (const day of days) {
    const daily = daily_forecast.find(item => datesFrom(item.time)[0] === day.date);
    if (day.wind) day.wind.direction = windDirection(day.wind.direction, daily?.daily_wind_icon);
    for (const [key, label] of Object.entries(periods)) {
      const entry = forecast.find(item => item.moment_day === label && datesFrom(item.time)[0] === day.date);
      day[key] = addPeriod(day[key], entry);
      // Le site retire un créneau passé. Conserver sa dernière lecture du même jour,
      // avec son heure réelle, uniquement si ce créneau a bien été consulté aujourd'hui.
      if (day[key] || day.date !== today || !previous?.checkedAt) continue;
      const old = previous.days?.find(item => item.date === day.date)?.[key];
      const time = old?.savedAt || previous.checkedAt;
      if (old?.sky && datesFrom(time)[0] === today && Date.parse(time) < Date.parse(checkedAt)) {
        day[key] = { ...old, savedAt: time };
      }
    }
  }
  return days;
}
