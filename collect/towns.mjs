import { paris } from '../public/places.mjs';

// Ces deux fonctions sont évaluées dans le navigateur, sur le tableau rendu.
function dailyCards(cards) {
  const number = node => {
    const text = node?.textContent.trim();
    return /^-?\d+\s*(°|km\/h)?$/.test(text) ? parseInt(text, 10) : null;
  };
  return cards.map(card => {
    const get = part => card.querySelector('.mf-day-carousel__' + part);
    return {
      day: number(get('dom')),
      min: number(get('t-min')),
      max: number(get('t-max')),
      sky: get('weather')?.alt || null,
      wind: {
        speed: number(get('wind-speed')),
        gust: number(get('gust')),
        direction: get('wind-arrow')?.alt || null,
      },
    };
  });
}

function moments(items) {
  const result = {};
  for (const item of items) {
    const get = part => item.querySelector('.mf-moments-row__' + part);
    const label = get('label')?.textContent.trim().toLowerCase();
    const key = { 'matin': 'morning', 'après-midi': 'afternoon' }[label];
    if (!key) continue;
    result[key] = {
      sky: get('icon')?.alt || null,
      wind: {
        direction: get('wind-arrow')?.alt || null,
        speed: parseInt(get('wind-value')?.textContent, 10),
        gust: parseInt(get('gust')?.textContent, 10),
      },
    };
  }
  return result;
}

export async function readTown(page, dates) {
  const cards = page.locator('.mf-day-carousel__card');
  await cards.nth(2).waitFor({ state: 'attached' });
  await page.locator('.mf-jh-switch__label--jours').evaluate(button => button.click());
  const summary = await cards.evaluateAll(dailyCards);
  const result = [];
  for (const date of dates) {
    const index = summary.findIndex(row => row.day === Number(date.slice(-2)));
    if (index < 0) throw new Error('Date absente du carrousel');
    await cards.nth(index).evaluate(button => button.click());
    const label = paris(date, { weekday: 'long', month: 'long', day: 'numeric' });
    const pattern = label.replace(/ (\d) /, (_, n) => n === '1' ? ' 0?1(?:er)? ' : ' 0?' + n + ' ');
    await page.locator('.mf-hero__date').filter({ hasText: new RegExp('^' + pattern + '$', 'i') }).waitFor();
    const periods = await page.locator('.mf-moments-row__item').evaluateAll(moments);
    const { day, ...values } = summary[index];
    result.push({ date, ...values, ...periods });
  }
  return result;
}
