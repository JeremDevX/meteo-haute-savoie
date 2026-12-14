import { datesFrom, dayNames, hours, paris } from './places.mjs';
import { copyLines, drawTable, tableRows, time } from './table.mjs';
import { fetchVigilance } from './vigilance.mjs';
import { enableRefresh } from './refresh.mjs';

const $ = selector => document.querySelector(selector);
const fullDate = day => paris(day, { dateStyle: 'full' });
const stamp = date => paris(date, { dateStyle: 'short', timeStyle: 'medium' });
const colors = ['', 'Verte', 'Jaune', 'Orange', 'Rouge'];
let dates, rows, data, refreshTimer, copyTimer;
let reading;
let selectedDate, dayIndex = 0;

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
  const badge = $('.warning-link');
  badge.className = 'warning-link level-' + map.level;
  const activeNames = map.alerts.filter(alert => Date.parse(alert.start) <= Date.now()).map(alert => alert.name);
  const suffix = activeNames.length ? ' · ' + activeNames.join(', ') : '';
  badge.querySelector('span').textContent = $('#signal').title + suffix;
  badge.hidden = false;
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
    detail.append(' ');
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
  $('.warning-link').hidden = true;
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
  const available = i => rows.some(row => hours.some(hour => row.days[i]?.hours?.[hour]));
  const chooseTomorrow = !selectedDate && !available(0) && available(1);
  dayIndex = selectedDate === dates[1] || chooseTomorrow ? 1 : 0;
  for (const button of document.querySelectorAll('[data-day]')) {
    const i = Number(button.dataset.day);
    button.setAttribute('aria-pressed', String(i === dayIndex));
    button.querySelector('span').textContent = paris(dates[i], { day: 'numeric', month: 'short' });
  }
  const message = $('#selection');
  message.hidden = !data || (!chooseTomorrow && available(dayIndex));
  message.textContent = chooseTomorrow
    ? 'Les créneaux du jour sont indisponibles. Le tableau affiche demain.'
    : 'Ce bulletin ne contient pas de prévisions horaires pour le jour sélectionné.';
  drawTable(rows, dates, dayIndex, snow);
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
  const count = rows.filter(r => r.days.every(Boolean)).length;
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
  return rows.some(row => row.days.some(Boolean));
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
  if (!dates.includes(selectedDate)) selectedDate = undefined;
  $('#today').dateTime = dates[0];
  $('#today').textContent = fullDate(dates[0]);
  const hour = Number(paris(Date.now(), { hour: '2-digit', minute: '2-digit' }).slice(0, 2));
  document.body.classList.toggle('night', hour >= 19 || hour < 7);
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
  const canCopy = status(message);
  const boundary = await vigilance;
  $('#copy').disabled = !canCopy;
  const now = new Date();
  const hourly = 3600000 - now.getTime() % 3600000;
  refreshTimer = setTimeout(refresh, Math.max(1000, Math.min(hourly, boundary - now, 30 * 60000) + 1000));
  return data;
}

async function copy() {
  const snow = !$('#snow').hidden;
  const header = snow ? 'Limite pluie-neige (m)' : 'Prévisions (°C) · min / max et vent du jour';
  const lines = copyLines(rows, dayIndex, snow);
  const warnings = [...$('#warnings').children].map(el => el.classList.contains('phenomenon')
    ? [...el.children].map(child => child.innerText).join(' · ') : el.innerText);
  if (!warnings.length) warnings.push($('#warnings').innerText);
  const text = [
    'Haute-Savoie · ' + dayNames[dayIndex] + ' · ' + fullDate(dates[dayIndex]) + ' · ' + header,
    'Source : Météo-France · Relevé du ' + stamp(data.checkedAt), $('#notice').textContent,
    ...(snow ? [$('#snow-summary').textContent] : []),
    ...lines, '',
    'Vigilance Météo-France', ...warnings,
    'https://vigilance.meteofrance.fr/fr/haute-savoie',
  ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('#copy span').textContent = 'Copié !';
  } catch {
    $('#copy span').textContent = 'Copie impossible';
  }
  $('#copy').dataset.feedback = $('#copy span').textContent;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    delete $('#copy').dataset.feedback;
    $('#copy span').textContent = $('#snow').hidden ? 'Copier le bulletin' : 'Copier les limites';
  }, 2600);
}

enableRefresh({ refresh, loadForecast });
for (const button of document.querySelectorAll('[data-day]')) {
  button.addEventListener('click', () => {
    selectedDate = dates[Number(button.dataset.day)];
    selectView();
  });
}
$('#compact').addEventListener('click', event => {
  const compact = document.body.classList.toggle('compact');
  event.currentTarget.setAttribute('aria-pressed', String(compact));
});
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
