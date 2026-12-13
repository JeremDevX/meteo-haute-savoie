import { paris, places } from './places.mjs';
import { weatherIcon, windIcon } from './icons.mjs';

const unavailable = '<span class="missing">Non disponible</span>';
const pin = '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10q0 5-8 12-8-7-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg>';
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const shortDate = date => paris(date, { day: 'numeric', month: 'short' });
export const time = stamp => paris(stamp, { timeStyle: 'medium' });

function headers(dates, snow) {
  const temp = 'Min / Max <span>°C</span>';
  const today = snow ? ['Matin', 'Après-midi'] : [temp, 'Matin', 'Après-midi', 'Vent'];
  const tomorrow = snow ? today : [temp, 'Tendance'];
  const group = (title, date, count) => '<th scope="colgroup" colspan="' + count
    + '" class="group">' + title + '<span>' + shortDate(date) + '</span></th>';
  const labels = fields => fields.map(label => '<th scope="col">' + label + '</th>').join('');
  return '<tr><th rowspan="2" scope="col">' + pin + 'Commune</th>'
    + group('Aujourd’hui', dates[0], today.length) + group('Demain', dates[1], tomorrow.length)
    + '</tr><tr>' + labels(today) + labels(tomorrow) + '</tr>';
}

function temperatures(day) {
  const value = n => Number.isFinite(n) ? String(n).replace('-', '−') + '°' : unavailable;
  if (!day) return unavailable;
  return '<div class="temp"><b>' + value(day.min) + '</b><span>/</span><b>' + value(day.max) + '</b></div>';
}

function skyLabel(sky) {
  if (!sky) return unavailable;
  return '<div class="sky">' + weatherIcon(sky) + '<span>'
    + escape(sky.replace(/^Eclair/, 'Éclair')) + '</span></div>';
}

function snowLabel({ lpn, precipitation, sky }) {
  const height = Number.isFinite(lpn);
  if (!height && lpn !== 'Non pertinent') return unavailable;
  const main = height ? '<b>' + lpn.toLocaleString('fr-FR') + ' m</b>'
    : escape(sky?.replace(/^Eclair/, 'Éclair') || 'Limite non chiffrée');
  const risk = precipitation ? 'Précip. ' + escape(precipitation) + ' %' : '';
  const detail = height ? escape(sky || '') : risk;
  return '<div class="snow-cell">' + weatherIcon(sky || '') + '<div>' + main
    + (detail ? '<small>' + detail + '</small>' : '') + '</div></div>';
}

function snowSummary(rows) {
  const items = rows.flatMap(row => [row.today, row.tomorrow]
    .flatMap(day => [day?.morning, day?.afternoon]));
  if (items.every(item => item?.lpn === 'Non pertinent')) {
    const lowRisk = items.every(item => /^≤\s*10$/.test(item.precipitation));
    return 'Météo-France ne donne aucune limite chiffrée pour ces deux jours.'
      + (lowRisk ? ' Le risque de précipitations est inférieur ou égal à 10 % sur les 60 créneaux.'
        : ' Le tableau indique le temps prévu et le risque de précipitations quand il est publié.');
  }
  return 'La limite est indiquée en mètres. Quand Météo-France la juge non pertinente, le tableau affiche le temps prévu et, si disponible, le risque de précipitations.';
}

function period(item, snow) {
  if (!item) return unavailable;
  const html = snow ? snowLabel(item) : skyLabel(item.sky);
  if (!item.savedAt) return html;
  return html + '<small class="saved">Relevé à ' + time(item.savedAt) + '</small>';
}

function windLabel(wind) {
  if (!wind || !Number.isFinite(wind.speed)) return unavailable;
  const direction = wind.direction || '';
  const gust = wind.gust > 0 ? '<small>Rafales à ' + escape(wind.gust) + ' km/h</small>' : '';
  return '<div class="wind">' + windIcon(direction) + '<span>' + wind.speed
    + ' <span>km/h</span></span> <em>' + escape(direction) + '</em></div>' + gust;
}

function columns(day, tomorrow, snow) {
  const cell = (label, data, cls = '') => '<td class="' + cls + '" data-label="' + label + '">' + data + '</td>';
  if (snow) {
    return cell('Matin', period(day?.morning, true), tomorrow ? 'next' : 'first')
      + cell('Après-midi', period(day?.afternoon, true));
  }
  const first = cell('Min / Max', temperatures(day), tomorrow ? 'next' : 'first');
  if (tomorrow) return first + cell('Tendance', skyLabel(day?.sky), 'trend');
  return first + cell('Matin', period(day?.morning)) + cell('Après-midi', period(day?.afternoon))
    + cell('Vent', windLabel(day?.wind), 'wind-cell');
}

export function tableRows(data, dates) {
  return places.map(place => {
    const row = data?.rows.find(r => r.name === place.name);
    const [today, tomorrow] = dates.map(date => row?.days?.find(day => day.date === date));
    return { ...place, today, tomorrow, checkedAt: row?.checkedAt, issuedAt: row?.issuedAt };
  });
}

export function drawTable(rows, dates, snow) {
  const table = document.querySelector('table');
  if (snow) document.querySelector('#snow-summary').textContent = snowSummary(rows);
  table.classList.toggle('limits', snow);
  table.setAttribute('aria-label', snow ? 'Limite pluie-neige en mètres' : 'Prévisions de Haute-Savoie');
  table.tHead.innerHTML = headers(dates, snow);
  table.tBodies[0].innerHTML = rows.map(place => {
    const altitude = place.altitude ? ' <span class="altitude">' + place.altitude.toLocaleString('fr-FR') + ' m</span>' : '';
    return '<tr><th scope="row"><a href="' + place.url + '" title="Source : Météo-France" target="_blank" rel="noopener">'
      + place.name + altitude + '</a></th>' + columns(place.today, false, snow)
      + columns(place.tomorrow, true, snow) + '</tr>';
  }).join('');
  const note = document.querySelector('#archive');
  note.hidden = !table.querySelector('.saved');
  note.textContent = 'Les créneaux horodatés ne figurent plus sur la page du jour. Leur dernière prévision vérifiée aujourd’hui est conservée.';
  document.querySelector('#links').innerHTML = rows.map(row => {
    const stamp = row.checkedAt ? time(row.checkedAt) : unavailable;
    const issued = row.issuedAt ? ' · édition du ' + shortDate(row.issuedAt) + ' à ' + time(row.issuedAt) : '';
    return '<li><a href="' + row.url + '" target="_blank" rel="noopener">' + row.name
      + ' ↗</a> · ' + stamp + issued + '</li>';
  }).join('');
}

export function showMaps(dates) {
  const maps = document.querySelector('#maps');
  maps.innerHTML = '<strong>Carte Vigiciel · ARPÈGE</strong>';
  for (const [i, title] of ['Aujourd’hui', 'Demain'].entries()) {
    for (const hour of ['06', '12']) {
      const stamp = dates[i] + 'T' + hour + ':00:00Z';
      const link = document.createElement('a');
      link.href = 'https://vigiciel.fr/pluie-neige?g=lpn&modele=arpege&t=' + stamp;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = title + ' ' + paris(stamp, { hour: '2-digit' }) + ' ↗';
      maps.append(link);
    }
  }
}
