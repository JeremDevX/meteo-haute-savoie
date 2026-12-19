import { datesFrom, hours } from '../public/places.mjs';

const periods = { morning: 'matin', afternoon: 'après-midi' };
const localHour = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', timeZone: 'Europe/Paris' });

// À Avoriaz, la page demande aussi les prévisions du sommet, avec un autre identifiant.
export function selectSource(replies, id, altitude, now) {
  if (!id) return null;
  return replies.find(item => {
    const data = item?.properties;
    if (data?.insee !== id || (altitude != null && Number(data.altitude) !== altitude)) return false;
    const age = now - Date.parse(item.update_time);
    return age >= -300000 && age <= 12 * 3600000 && Array.isArray(data.forecast);
  }) ?? null;
}

function addPeriod(displayed, entry, riskLabel) {
  if (!displayed && !entry) return null;
  const limit = entry?.rain_snow_limit;
  const valid = Number.isFinite(limit) && limit >= 0 && limit <= 10000;
  // Le libellé conserve les bornes publiées, par exemple « ≤ 10 ».
  const risk = String(riskLabel ?? '').trim();
  return {
    ...displayed,
    sky: displayed?.sky || (typeof entry?.weather_description === 'string' && entry.weather_description) || null,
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

// Météo-France fournit les vitesses en m/s, affichées par pas de 5 km/h.
function speed(value) {
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 3.6 / 5) * 5 : null;
}

// Utiliser les champs de la même fiche si le graphique n'a pas rendu la journée.
function completeSummary(day, daily) {
  if (!daily) {
    if (day.wind) day.wind.direction = windDirection(day.wind.direction);
    return;
  }
  if (Number.isFinite(daily.T_min)) day.min ??= Math.round(daily.T_min);
  if (Number.isFinite(daily.T_max)) day.max ??= Math.round(daily.T_max);
  if (typeof daily.daily_weather_description === 'string') day.sky ||= daily.daily_weather_description;
  const wind = day.wind ??= {};
  wind.speed ??= speed(daily.daily_wind_speed);
  wind.gust ??= speed(daily.daily_wind_speed_gust) || null;
  wind.direction = windDirection(wind.direction ?? String(daily.daily_wind_direction ?? ''), daily.daily_wind_icon);
}

function readHour(entry) {
  const suffix = String(entry.weather_icon || '').slice(-1);
  return {
    ...addPeriod(null, entry, entry.precipitation_hazard_1h_2),
    temperature: Number.isFinite(entry.T) ? Math.round(entry.T) : null,
    night: suffix === 'n' ? true : suffix === 'j' ? false : null,
    wind: {
      speed: speed(entry.wind_speed),
      gust: speed(entry.wind_speed_gust) || null,
      direction: windDirection(String(entry.wind_direction ?? ''), entry.wind_icon),
    },
  };
}

function savedPeriod(old, previousTime, date, checkedAt) {
  const savedAt = old?.savedAt || previousTime;
  const timestamp = Date.parse(savedAt);
  if (!old || !(timestamp < checkedAt) || datesFrom(timestamp)[0] !== date) return null;
  return { ...old, savedAt };
}

function hourlyForecast(hourly) {
  const slots = new Map();
  // Le sélecteur montagne utilise l’heure UTC, le sélecteur des villes l’heure
  // locale. Comparer les mêmes instants à partir de leur horodatage complet.
  for (const entry of hourly?.properties?.forecast ?? []) {
    if (typeof entry?.time !== 'string' || !/(?:Z|\+00:00)$/.test(entry.time)) continue;
    const instant = Date.parse(entry.time);
    if (!Number.isFinite(instant) || instant % 3600000 !== 0) continue;
    const hour = localHour.format(instant);
    if (!hours.includes(hour)) continue;
    const [date] = datesFrom(instant);
    slots.set(date + hour, readHour(entry));
  }
  return slots;
}

export function completeDays(days, source, previous, checkedAt, hourly) {
  const { forecast = [], daily_forecast = [] } = source?.properties ?? {};
  const slots = hourlyForecast(hourly);
  const now = Date.parse(checkedAt);
  const [today] = datesFrom(checkedAt);
  const current = localHour.format(now);
  const prior = previous?.days?.find(day => day.date === today);
  for (const day of days) {
    const daily = daily_forecast.find(item => datesFrom(item.time)[0] === day.date);
    completeSummary(day, daily);
    day.hours = {};
    for (const hour of hours) {
      const elapsed = day.date === today && hour <= current;
      const saved = elapsed && prior?.hours?.[hour];
      day.hours[hour] = slots.get(day.date + hour) ?? savedPeriod(saved, previous?.checkedAt, today, now);
    }
    for (const [key, label] of Object.entries(periods)) {
      const entry = forecast.find(item => item.moment_day === label && datesFrom(item.time)[0] === day.date);
      day[key] = addPeriod(day[key], entry, entry?.precipitation_hazard_6h_2);
      // Le site retire un créneau passé. Conserver sa dernière lecture du même jour,
      // avec son heure réelle, uniquement si ce créneau a bien été consulté aujourd'hui.
      if (day[key] || day.date !== today || !previous?.checkedAt) continue;
      const old = prior?.[key];
      if (old?.sky) day[key] = savedPeriod(old, previous.checkedAt, today, now);
    }
  }
  return days;
}

export function hasUpcomingHours([today, tomorrow], checkedAt) {
  const current = localHour.format(Date.parse(checkedAt));
  return hours.every(hour => (hour <= current || today.hours[hour]?.sky) && tomorrow.hours[hour]?.sky);
}
