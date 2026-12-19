import { selectSource } from './forecast.mjs';

const labels = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris',
});

// Exécuté par Playwright, dans le graphique « 7 jours » de Météo-France.
function readDay(slide, date) {
  const day = slide.closest('.atmogramme-container')
    .querySelector('.time_picker_list > .period_item.active');
  const text = (node, selector) => node.querySelector(selector)?.textContent.trim();
  const number = value => {
    const match = value?.match(/^(-?\d+)\s*(?:°|km\/h)?$/);
    return match ? Number(match[1]) : null;
  };
  function wind(node) {
    const speed = number(text(node, '.wind strong, .wind-speed strong'));
    const direction = node.querySelector('.wind img, .wind-speed img')?.alt
      .replace(/^Vent\s+/i, '').trim() || null;
    const gust = number(text(node, '.rafales_speed'));
    return speed === null && gust === null && !direction ? null : { speed, direction, gust };
  }
  function period(label) {
    const part = [...slide.querySelectorAll('.weather-item')]
      .find(node => text(node, '.h2')?.toLowerCase() === label);
    if (!part) return null;
    const sky = text(part, '.weather-item__weather-text p') || part.querySelector('.weather_temp img')?.alt;
    return { sky: sky || null, wind: wind(part), lpn: null };
  }
  return {
    date,
    min: number(text(day, '.weather_temp .min')),
    max: number(text(day, '.weather_temp .max')),
    sky: day.querySelector('.day_weather_icon img')?.alt || null,
    wind: wind(day),
    morning: period('matin'),
    afternoon: period('après-midi'),
  };
}

async function openStation(page, place) {
  const root = page.locator('#mf-atmogramme-v3-montagne');
  try {
    await root.locator('.time_picker_list .day .period_item').first().waitFor();
    await root.locator('#msc_7D').evaluate(tab => tab.click());
    await root.locator('.time_picker_list > .period_item .period.upper').first().waitFor();
    return root;
  } catch (error) {
    console.warn(place.name, 'Graphique indisponible', error.message.split('\n')[0]);
    return null;
  }
}

async function stationSource(replies, id, altitude = null) {
  const valid = (await Promise.all(replies)).filter(reply => {
    const metres = reply?.properties?.altitude;
    return (typeof metres === 'number' || typeof metres === 'string')
      && /^\d{1,4}$/.test(metres) && metres > 0 && metres <= 5000;
  });
  return selectSource(valid, id, altitude, Date.now());
}

async function readGraph(root, place, dates, altitude) {
  const days = dates.map(date => ({ date }));
  if (!root || !altitude) return days;
  const page = root.page();
  // La station peut être la deuxième fiche. Utiliser l'altitude de cette édition.
  const metres = String(altitude).replace(/(\d)(\d{3})$/, '$1\\s*$2');
  const station = root.locator('.slider_item.multiple').filter({
    has: page.locator('.li-ski-station span', { hasText: new RegExp('^\\s*à\\s*' + metres + '\\s*m\\s*$', 'i') }),
  });
  for (const day of days) {
    const { date } = day;
    const full = labels.format(new Date(date + 'T12:00:00Z'))
      .replace(/ (\d) /, (_, day) => day === '1' ? ' 0?1(?:er)? ' : ` 0?${day} `);
    const short = full.slice(0, full.lastIndexOf(' '));
    const tab = root.locator('.time_picker_list > .period_item').filter({
      has: page.locator('.period', { hasText: new RegExp(`^${short}$`, 'i') }),
    });
    const slide = station.filter({
      has: page.locator('.day_date', { hasText: new RegExp(`^${full}$`, 'i') }),
    });
    try {
      await tab.evaluate(item => item.click());
      await slide.locator('.weather-item').first().waitFor();
      Object.assign(day, await slide.evaluate(readDay, date));
    } catch (error) {
      // Garder les jours déjà lus. completeDays utilise les réponses de la même fiche.
      console.warn(place.name, date, 'Graphique incomplet', error.message.split('\n')[0]);
      break;
    }
  }
  return days;
}

export async function readStation(page, place, dates, { id, summaries, hourly }) {
  if (!id || id !== place.stationId) throw new Error('Identifiant de station incorrect');
  const root = await openStation(page, place);
  const summary = await stationSource(summaries, id);
  const altitude = summary && Number(summary.properties.altitude);
  const days = await readGraph(root, place, dates, altitude);
  const details = await stationSource(hourly, id, altitude);
  // La réponse horaire contient aussi une synthèse par jour.
  const source = summary ?? details;
  if (!source) throw new Error('Aucune édition récente pour la station ' + id);
  return { days, source, details, altitude: Number(source.properties.altitude) };
}
