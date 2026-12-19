import { readFile, rename, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { places, datesFrom } from '../public/places.mjs';
import { readStation } from './stations.mjs';
import { readTown } from './towns.mjs';
import { completeDays, hasUpcomingHours, selectSource } from './forecast.mjs';

async function getPrevious() {
  try {
    if (!process.env.GITHUB_ACTIONS) return JSON.parse(await readFile('public/bulletin.json', 'utf8'));
    const res = await fetch('https://jeremdevx.github.io/meteo-haute-savoie/bulletin.json', {
      cache: 'no-store', signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = await res.text();
      if (data.length < 500000) return JSON.parse(data);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Créneaux précédents indisponibles.', error.message);
  }
  return null;
}

async function readForecast(page, place, dates) {
  // Les deux réponses sont déjà chargées par les onglets Jours et Heures.
  const summaries = [];
  const hourly = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (!url.pathname.endsWith('/forecast/gp') || !response.ok()) return;
    if (url.searchParams.has('instants')) summaries.push(response.json().catch(() => null));
    else if (url.searchParams.get('day') === '2') hourly.push(response.json().catch(() => null));
  });
  const res = await page.goto(place.url, { waitUntil: 'domcontentloaded', timeout: 24000 });
  if (!res?.ok() || new URL(page.url()).pathname !== new URL(place.url).pathname) {
    throw new Error('Page inattendue, HTTP ' + res?.status());
  }
  const id = await page.evaluate(() => {
    const settings = window.drupalSettings;
    return (settings?.mf_atmogramme_v3_default || settings?.mf_atmogramme_v3_montagne)?.poi?.id;
  });
  if (place.stationId) return readStation(page, place, dates, { id, summaries, hourly });
  const days = await readTown(page, dates);
  const now = Date.now();
  const source = selectSource(await Promise.all(summaries), id, null, now);
  const details = selectSource(await Promise.all(hourly), id, null, now);
  if (summaries.length && !source) throw new Error('Édition Météo-France invalide ou hors délai');
  return { days, source, details };
}

async function load(page, place, dates, previous) {
  const { days, source, details, altitude } = await readForecast(page, place, dates);
  const checkedAt = new Date().toISOString();
  // Ne pas rattacher les anciens créneaux à une altitude différente.
  const prior = previous?.altitude === altitude ? previous : null;
  completeDays(days, source, prior, checkedAt, details);
  const available = days.some(day => day.min != null || day.max != null || day.sky
    || Object.values(day.hours).some(item => item?.sky && !item.savedAt));
  if (!available) throw new Error('Prévision vide');
  const issuedAt = source?.update_time;
  console.log(place.name, altitude ?? '', days[0].min, days[0].max, days[1].sky, issuedAt || 'DOM seul');
  return { name: place.name, altitude, checkedAt, issuedAt, days };
}

async function visit(browser, place, dates, previous) {
  let partial;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await wait(1200 + Math.random() * 800);
    const page = await browser.newPage({
      locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 1440, height: 980 },
    });
    page.setDefaultTimeout(11000);
    await page.route('**/*', route => {
      const request = route.request();
      const host = new URL(request.url()).hostname;
      const keep = /(^|\.)meteofrance\.(com|fr)$/.test(host)
        && !['image', 'font', 'media'].includes(request.resourceType());
      return keep ? route.continue() : route.abort();
    });
    try {
      const row = await load(page, place, dates, previous);
      const days = row.days.slice(0, 2);
      if (days.every(day => day.min != null && day.max != null && day.sky)
          && days[1].morning?.sky && days[1].afternoon?.sky && hasUpcomingHours(days, row.checkedAt)) return row;
      partial = row;
      console.warn(place.name, 'Prévision partielle');
    } catch (error) {
      console.warn(place.name, error.message.split('\n')[0]);
    } finally {
      await page.close();
    }
  }
  return partial ?? { name: place.name, days: [] };
}

const dates = datesFrom(Date.now());
const previous = await getPrevious();
const browser = await chromium.launch({ channel: 'chrome' });
const rows = [];
let index = 0;
async function worker() {
  while (index < places.length) {
    const i = index++;
    const place = places[i];
    const prior = previous?.rows?.find(row => row.name === place.name);
    rows[i] = await visit(browser, place, dates, prior);
  }
}
try {
  await Promise.all([worker(), worker(), worker()]);
} finally {
  await browser.close();
}
const checkedAt = new Date().toISOString();
const count = rows.filter(row => row.checkedAt).length;
if (!count || datesFrom(checkedAt)[0] !== dates[0]) throw new Error('Collecte invalide ou changement de date');
console.log(count + '/' + places.length + ' lieux vérifiés');
await writeFile('public/bulletin.tmp', JSON.stringify({ checkedAt, rows, runId: process.env.GITHUB_RUN_ID }));
await rename('public/bulletin.tmp', 'public/bulletin.json');
