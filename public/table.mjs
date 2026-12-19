import { dayNames, hours, mapLink, paris, periods, places } from './places.mjs';
import { periodIcon, weatherIcon, windIcon } from './icons.mjs';
import { detailRow } from './details.mjs';

const unavailable = '<span class="missing">Non disponible</span>';
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const skyText = sky => sky?.replace(/^Eclair/, 'Éclair') || '';
const degrees = n => Number.isFinite(n) ? String(n).replace('-', '−') + '°' : unavailable;
const shortDate = date => paris(date, { day: 'numeric', month: 'short' });
export const time = stamp => paris(stamp, { timeStyle: 'medium' });

export function tableRows(data, dates) {
  return places.map(place => {
    const row = data?.rows.find(r => r.name === place.name);
    const days = dates.slice(0, 2).map(date => row?.days?.find(day => day.date === date));
    const altitude = place.stationId && Number.isInteger(row?.altitude) ? row.altitude : null;
    return { ...place, altitude, days, checkedAt: row?.checkedAt, issuedAt: row?.issuedAt };
  });
}

// Un ancien bulletin ne donne que deux synthèses. Ne jamais leur attribuer une heure.
function slotsFor(rows, index) {
  if (!rows.some(row => hours.some(hour => row.days[index]?.hours?.[hour])) &&
      rows.some(row => row.days[index]?.morning || row.days[index]?.afternoon)) {
    return [
      { label: 'Matin', title: 'Synthèse', read: day => day?.morning },
      { label: 'Après-midi', title: 'Synthèse', read: day => day?.afternoon },
    ];
  }
  return hours.map((hour, i) => ({
    label: hour + ' h', title: periods[i], read: day => day?.hours?.[hour],
  }));
}

function heading(label, sub, cls, icon = '') {
  return '<th scope="col" class="' + cls + '"><div>' + icon + label + '</div><small>' + sub + '</small></th>';
}

function headers(slots, dates, index, snow) {
  const columns = slots.map((slot, i) => heading(slot.label, slot.title, 'moment p' + i, periodIcon(i)));
  if (!snow) {
    columns.unshift(heading('Min / Max', '°C', 'range'));
    columns.push(heading('Vent', 'km/h', 'breeze'));
  }
  columns.push(heading(dayNames[1 - index], shortDate(dates[1 - index]), 'other'));
  return '<tr>' + heading('Commune', 'Haute-Savoie', 'place') + columns.join('') + '</tr>';
}

function temperatures(day) {
  if (!day) return unavailable;
  const span = '<span class="range-line" aria-hidden="true">/</span>';
  return '<span class="temp"><b>' + degrees(day.min) + '</b>' + span + '<b>' + degrees(day.max) + '</b></span>';
}

function windLabel(wind) {
  if (!Number.isFinite(wind?.speed)) return unavailable;
  const direction = wind.direction || '';
  const gust = wind.gust > 0 ? '<small>Rafales à ' + escape(wind.gust) + ' km/h</small>' : '';
  return '<div class="wind">' + windIcon(direction) + '<span>' + wind.speed
    + ' <span>km/h</span></span></div><small>' + escape(direction) + '</small>' + gust;
}

function momentLabel(item, snow) {
  if (!item) return unavailable;
  const sky = escape(skyText(item.sky));
  const risk = item.precipitation ? 'Précip. ' + item.precipitation + ' %' : '';
  let value = degrees(item.temperature);
  let detail = sky || unavailable;
  if (snow) {
    if (Number.isFinite(item.lpn)) value = item.lpn.toLocaleString('fr-FR') + ' m';
    else if (item.lpn === 'Non pertinent') {
      value = escape(risk || 'Sans objet');
    } else value = unavailable;
  } else if (!Number.isFinite(item.temperature) && sky) {
    value = sky;
    detail = '';
  }
  const saved = item.savedAt ? '<small class="saved">Relevé à ' + time(item.savedAt) + '</small>' : '';
  const wind = item.wind;
  const speed = Number.isFinite(wind?.speed) ? 'Vent ' + (wind.direction || '') + ' ' + wind.speed + ' km/h' : '';
  const tip = [speed, wind?.gust > 0 && 'Rafales à ' + wind.gust + ' km/h', risk].filter(Boolean).join(' · ');
  return '<div class="reading" title="' + escape(tip) + '">' + weatherIcon(item.sky || '', item.night)
    + '<div><strong>' + value + '</strong><small>' + detail + '</small>' + saved + '</div></div>';
}

function comparison(day, label) {
  const sky = day?.sky;
  const summary = day ? '<div class="reading">' + weatherIcon(sky || '')
    + '<div>' + temperatures(day) + '<small>' + (escape(skyText(sky)) || unavailable) + '</small></div></div>' : unavailable;
  return '<td class="other" data-label="' + label + '">' + summary + '</td>';
}

function rowHtml(place, index, snow, slots) {
  const day = place.days[index];
  const altitude = place.altitude ? ' <span class="altitude">' + place.altitude.toLocaleString('fr-FR') + ' m</span>' : '';
  const name = '<th scope="row" class="place"><div class="town"><button type="button" class="expand" aria-expanded="false"'
    + ' title="Détail horaire" aria-label="Détail horaire · ' + place.name + '">'
    + '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>'
    + '<a href="' + place.url + '" title="Source : Météo-France" target="_blank" rel="noopener">'
    + place.name + altitude + '</a></div></th>';
  const items = slots.map((slot, i) => '<td class="moment p' + i + '" data-label="' + slot.label + '">'
    + momentLabel(slot.read(day), snow) + '</td>');
  if (!snow) {
    items.unshift('<td class="range">' + temperatures(day) + '</td>');
    items.push('<td class="breeze">' + windLabel(day?.wind) + '</td>');
  }
  return '<tr class="forecast">' + name + items.join('') + comparison(place.days[1 - index], dayNames[1 - index]) + '</tr>';
}

function renderRows(body, rows, index, snow, slots) {
  const expanded = body.querySelector('[aria-expanded="true"]')?.closest('tr').sectionRowIndex;
  const focused = [...body.querySelectorAll('.forecast')].indexOf(document.activeElement?.closest('.forecast'));
  body.innerHTML = rows.map(place => rowHtml(place, index, snow, slots)).join('');
  const forecasts = [...body.rows];
  function toggle(tr) {
    const active = body.querySelector('[aria-expanded="true"]');
    const button = tr.querySelector('.expand');
    if (active) {
      active.setAttribute('aria-expanded', 'false');
      body.querySelector('.details').remove();
    }
    if (active === button) return;
    button.setAttribute('aria-expanded', 'true');
    detailRow(tr, rows[forecasts.indexOf(tr)].days[index], slots);
  }
  if (expanded != null) toggle(forecasts[expanded]);
  if (forecasts[focused]) forecasts[focused].querySelector('.expand').focus({ preventScroll: true });
  body.onclick = event => {
    const tr = event.target.closest('.forecast');
    if (!tr || event.target.closest('a')) return;
    if (event.target.closest('button') || !window.getSelection()?.toString()) toggle(tr);
  };
}

function showMaps(date) {
  const links = hours.map(hour => '<a href="' + mapLink(date, hour) + '" target="_blank" rel="noopener">'
    + hour + ' h ↗</a>');
  document.querySelector('#maps').innerHTML = '<strong>Vigiciel · ARPÈGE</strong>' + links.join('');
}

function snowSummary(items) {
  if (items.every(item => item?.lpn === 'Non pertinent')) {
    const lowRisk = items.every(item => /^≤\s*10$/.test(item.precipitation));
    return 'Météo-France ne donne aucune limite chiffrée pour ce jour.'
      + (lowRisk ? ' Le risque de précipitations est inférieur ou égal à 10 % sur les ' + items.length + ' créneaux.'
        : ' Le tableau indique le temps prévu et le risque de précipitations quand il est publié.');
  }
  return 'La limite est indiquée en mètres. Quand Météo-France la juge non pertinente, le tableau affiche le temps prévu et, si disponible, le risque de précipitations.';
}

export function drawTable(rows, dates, index, snow) {
  const table = document.querySelector('table');
  const slots = slotsFor(rows, index);
  const items = rows.flatMap(row => slots.map(slot => slot.read(row.days[index])));
  if (snow) {
    document.querySelector('#snow-summary').textContent = snowSummary(items);
    showMaps(dates[index]);
  }
  table.classList.toggle('limits', snow);
  table.classList.toggle('legacy', slots.length === 2);
  const subject = snow ? 'Limite pluie-neige en mètres' : 'Prévisions de Haute-Savoie';
  table.setAttribute('aria-label', subject + ' · ' + dayNames[index] + ' ' + shortDate(dates[index]));
  table.tHead.innerHTML = headers(slots, dates, index, snow);
  renderRows(table.tBodies[0], rows, index, snow, slots);
  const note = document.querySelector('#archive');
  note.hidden = !items.some(item => item?.savedAt);
  note.textContent = '« Relevé à » indique la dernière collecte d’un créneau que Météo-France a retiré. Il s’agit de la prévision publiée avant son échéance.';
  document.querySelector('#links').innerHTML = rows.map(row => {
    const stamp = row.checkedAt ? time(row.checkedAt) : unavailable;
    const issued = row.issuedAt ? ' · édition du ' + shortDate(row.issuedAt) + ' à ' + time(row.issuedAt) : '';
    return '<li><a href="' + row.url + '" target="_blank" rel="noopener">' + row.name
      + ' ↗</a> · ' + stamp + issued + '</li>';
  }).join('');
}

// Les libellés visuels des cartes mobiles et l’ordre des colonnes ne doivent
// pas modifier le texte que l’animateur reprend à l’antenne.
export function copyLines(rows, index, snow) {
  const slots = slotsFor(rows, index);
  const summary = day => day ? [day.min, day.max].map(n => Number.isFinite(n) ? n + '°' : 'Non disponible').join(' / ') : 'Non disponible';
  return rows.map(place => {
    const day = place.days[index], other = place.days[1 - index];
    const parts = [place.name + (place.altitude ? ' ' + place.altitude + ' m' : '')];
    if (!snow) parts.push(summary(day));
    for (const slot of slots) {
      const item = slot.read(day);
      let value = skyText(item?.sky);
      if (snow) {
        if (Number.isFinite(item?.lpn)) value = item.lpn + ' m, ' + value;
        else if (item?.lpn === 'Non pertinent') value += item.precipitation ? ', précip. ' + item.precipitation + ' %' : ', sans objet';
        else value = '';
      } else if (Number.isFinite(item?.temperature)) value = item.temperature + '° ' + value;
      const saved = item?.savedAt ? ' (relevé à ' + time(item.savedAt) + ')' : '';
      parts.push(slot.label + ' ' + (value || 'Non disponible') + saved);
    }
    const wind = day?.wind;
    if (!snow) parts.push(Number.isFinite(wind?.speed) ? 'Vent ' + wind.speed + ' km/h ' + (wind.direction || '')
      + (wind.gust > 0 ? ', rafales à ' + wind.gust + ' km/h' : '') : 'Vent non disponible');
    parts.push(dayNames[1 - index] + ' ' + summary(other) + ' ' + skyText(other?.sky));
    return parts.join(' | ');
  });
}
