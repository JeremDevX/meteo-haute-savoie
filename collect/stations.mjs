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

export async function readStation(page, place, dates, source = null) {
  const { altitude, insee } = source?.properties ?? {};
  if ((altitude != null && Number(altitude) !== place.altitude) ||
      (insee != null && String(insee) !== new URL(place.url).pathname.split('/').pop())) {
    throw new Error(`Station ou altitude incorrecte pour ${place.name}`);
  }
  const root = page.locator('#mf-atmogramme-v3-montagne');
  await root.locator('.time_picker_list .day .period_item').first().waitFor();
  await root.locator('#msc_7D').evaluate(tab => tab.click());
  await root.locator('.time_picker_list > .period_item .period.upper').first().waitFor();

  // À Avoriaz, la première fiche concerne le sommet. Le bandeau de synthèse
  // donne le point principal, les fiches détaillées reprennent les deux altitudes.
  const station = root.locator('.slider_item.multiple').filter({
    has: page.locator('.li-ski-station span', { hasText: new RegExp(`^à\\s*${place.altitude}\\s*m$`) }),
  });
  const days = [];
  for (const date of dates) {
    const full = labels.format(new Date(date + 'T12:00:00Z'))
      .replace(/ (\d) /, (_, day) => day === '1' ? ' 0?1(?:er)? ' : ` 0?${day} `);
    const short = full.slice(0, full.lastIndexOf(' '));
    const tab = root.locator('.time_picker_list > .period_item').filter({
      has: page.locator('.period', { hasText: new RegExp(`^${short}$`, 'i') }),
    });
    await tab.evaluate(item => item.click());
    const slide = station.filter({
      has: page.locator('.day_date', { hasText: new RegExp(`^${full}$`, 'i') }),
    });
    await slide.locator('.weather-item').first().waitFor();
    days.push(await slide.evaluate(readDay, date));
  }
  return days;
}
