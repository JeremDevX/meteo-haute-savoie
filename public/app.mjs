import { datesFrom, paris } from './places.mjs';
import { drawTable, showMaps, tableRows, time } from './table.mjs';
import { fetchVigilance } from './vigilance.mjs';
import { enableRefresh } from './refresh.mjs';

const $ = selector => document.querySelector(selector);
const fullDate = day => paris(day, { dateStyle: 'full' });
const stamp = date => paris(date, { dateStyle: 'short', timeStyle: 'medium' });
const colors = ['', 'Verte', 'Jaune', 'Orange', 'Rouge'];
let dates, rows, data, refreshTimer, copyTimer;
let reading;

function add(parent, tag, content, className = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = content;
  parent.append(el);
  return el;
}

function showWarnings(map) {
  const box = $('#warnings');
  box.replaceChildren();
  $('#signal').className = 'level-' + map.level;
  $('#signal').title = 'Vigilance ' + colors[map.level].toLowerCase();
  const info = add(box, 'div', '', 'alert-status');
  add(info, 'b', colors[map.level], 'badge level-' + map.level);
  add(info, 'span', map.level === 1
    ? 'Aucune vigilance météorologique particulière en cours en Haute-Savoie. Département en vigilance verte.'
    : 'Vigilance en cours en Haute-Savoie (74).');
  const advice = new Set();
  for (const alert of map.alerts) {
    const active = Date.parse(alert.start) <= Date.now();
    const range = alert.timingKnown ? 'du ' + stamp(alert.start) + ' au ' + stamp(alert.end)
      : 'horaires non disponibles';
    const detail = add(box, 'div', '', 'phenomenon');
    add(detail, 'strong', (active ? 'En cours' : 'À venir') + ' · ' + alert.name
      + ' · ' + colors[alert.level].toLowerCase());
    add(detail, 'span', range);
    for (const line of alert.advice) advice.add(line);
    if (alert.bulletin.length) {
      const block = add(box, 'details', '');
      add(block, 'summary', 'Bulletin de suivi · ' + alert.name);
      for (const line of alert.bulletin) add(block, 'p', line);
    }
  }
  for (const line of advice) add(box, 'p', line);
  add(box, 'small', 'Carte du ' + stamp(map.issuedAt) + ' · Vérifiée le ' + stamp(Date.now())
    + ' · Maximum du jour : ' + colors[map.dayLevel].toLowerCase());
}

async function checkWarnings() {
  $('#signal').className = '';
  $('#signal').removeAttribute('title');
  $('#warnings').textContent = 'Consultation de la carte départementale…';
  try {
    const map = await fetchVigilance();
    showWarnings(map);
    const boundaries = map.alerts.flatMap(a => [Date.parse(a.start), Date.parse(a.end)]);
    return Math.min(...boundaries.filter(d => d > Date.now()), Date.parse(map.validUntil));
  } catch (error) {
    console.warn(error);
    $('#warnings').textContent = 'Non disponible. Consultez la carte officielle de la Haute-Savoie.';
    return Date.now() + 5 * 60000;
  }
}

function selectView() {
  const snow = location.hash === '#pluie-neige';
  $('#snow').hidden = !snow;
  const current = location.hash || '#previsions';
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  drawTable(rows, dates, snow);
  $('#copy span').textContent = snow ? 'Copier les limites' : 'Copier le bulletin';
}

async function loadForecast() {
  const res = await fetch('bulletin.json?t=' + Date.now(), {
    cache: 'no-store', signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error('Bulletin indisponible');
  const bulletin = await res.json();
  const age = Date.now() - Date.parse(bulletin.checkedAt);
  if (!Array.isArray(bulletin.rows) || !Number.isFinite(age) || age < -300000) {
    throw new Error('Bulletin non vérifiable');
  }
  if (age > 3 * 3600000) throw new Error('Dernière collecte trop ancienne, le ' + stamp(bulletin.checkedAt));
  return bulletin;
}

function status(message) {
  const notice = $('#notice');
  const count = rows.filter(r => r.today && r.tomorrow).length;
  const date = data?.checkedAt;
  const old = date && (Date.now() - Date.parse(date) > 90 * 60000 || datesFrom(date)[0] !== dates[0]);
  if (old) message = 'Relevé du ' + stamp(date) + '. Nouvelle vérification des prévisions en attente.';
  if (data && count < rows.length) message += ' Prévisions disponibles pour ' + count + ' lieux sur 15.';
  notice.textContent = message;
  notice.hidden = !message;
  $('#checked').textContent = date ? (old ? 'Relevé du ' + stamp(date) : 'Collecte à ' + time(date))
    : 'Prévisions indisponibles';
  $('#stamp').textContent = 'Bulletin du ' + fullDate(dates[0]) + '. Dernière vérification des prévisions'
    + (date ? ' le ' + stamp(date) + '.' : ' indisponible.');
  return count;
}

// Une lecture automatique ne doit pas écraser le résultat d’une collecte manuelle.
function refresh(published) {
  if (reading) return published ? reading.then(() => refresh(published)) : reading;
  reading = reload(published).finally(() => { reading = null; });
  return reading;
}

async function reload(published) {
  clearTimeout(refreshTimer);
  $('#checked').textContent = 'Vérification en cours…';
  $('#copy').disabled = true;
  dates = datesFrom(Date.now());
  $('#today').dateTime = dates[0];
  $('#today').textContent = fullDate(dates[0]);
  showMaps(dates);
  const vigilance = checkWarnings();
  if (!rows) {
    rows = tableRows(null, dates);
    selectView();
    $('table').classList.add('loading');
  }
  let message = '';
  try {
    data = published ?? await loadForecast();
  } catch (error) {
    data = null;
    message = error.message + '. Consultez les liens officiels par commune.';
  }
  rows = tableRows(data, dates);
  $('table').classList.remove('loading');
  selectView();
  const count = status(message);
  const boundary = await vigilance;
  $('#copy').disabled = count === 0;
  const now = new Date();
  const hourly = 3600000 - now.getTime() % 3600000;
  refreshTimer = setTimeout(refresh, Math.max(1000, Math.min(hourly, boundary - now, 30 * 60000) + 1000));
  return data;
}

async function copy() {
  const snow = !$('#snow').hidden;
  const header = snow ? 'Limite pluie-neige (m)' : 'Prévisions (°C)';
  const today = snow ? 'Matin / Après-midi' : 'Min / Max, matin, après-midi, vent';
  const tomorrow = snow ? today : 'Min / Max, tendance';
  const lines = [...document.querySelectorAll('tbody tr')].map(tr =>
    [...tr.cells].map(td => td.innerText.trim().replace(/\s*\n\s*/g, ' ')).join(' | '));
  const warnings = [...$('#warnings').children].map(el => el.classList.contains('phenomenon')
    ? [...el.children].map(child => child.innerText).join(' · ') : el.innerText);
  if (!warnings.length) warnings.push($('#warnings').innerText);
  const text = [
    'Haute-Savoie · ' + fullDate(dates[0]) + ' · ' + header,
    'Source : Météo-France · Relevé du ' + stamp(data.checkedAt), $('#notice').textContent,
    ...(snow ? [$('#snow-summary').textContent] : []),
    'Aujourd’hui · ' + today + ' | Demain · ' + tomorrow, ...lines, '',
    'Vigilance Météo-France', ...warnings,
    'https://vigilance.meteofrance.fr/fr/haute-savoie',
  ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('#copy span').textContent = 'Copié !';
  } catch {
    $('#copy span').textContent = 'Copie impossible';
  }
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { $('#copy span').textContent = $('#snow').hidden
    ? 'Copier le bulletin' : 'Copier les limites'; }, 2600);
}

enableRefresh({ refresh, loadForecast, latest: () => data });
$('#copy').addEventListener('click', copy);
window.addEventListener('hashchange', () => {
  selectView();
  const section = location.hash === '#vigilance' || location.hash === '#sources';
  if (section) $(location.hash).scrollIntoView();
  else window.scrollTo(0, 0);
});
window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (!data || dates[0] !== datesFrom(Date.now())[0]
      || Date.now() - Date.parse(data.checkedAt) > 3600000)) refresh();
});
refresh();
