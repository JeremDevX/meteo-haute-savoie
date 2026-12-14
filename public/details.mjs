import { hours } from './places.mjs';

const svgNS = 'http://www.w3.org/2000/svg';

function chartNode(parent, tag, attrs, value) {
  const shape = document.createElementNS(svgNS, tag);
  for (const [key, val] of Object.entries(attrs)) shape.setAttribute(key, val);
  if (value !== undefined) shape.textContent = value;
  parent.append(shape);
  return shape;
}

function temperatures(parent, day) {
  const series = hours.map(hour => day?.hours?.[hour]?.temperature);
  if (!series.every(Number.isFinite)) return;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const label = hours.map((h, i) => h + ' h ' + series[i] + ' °C').join(', ');
  const svg = chartNode(parent, 'svg', {
    viewBox: '0 0 310 120', role: 'img', 'aria-label': 'Températures, ' + label,
  });
  const points = series.map((t, i) => [
    24 + (Number(hours[i]) - 7) * 20,
    54 - 44 * (t - (min + max) / 2) / Math.max(3, max - min),
  ]);
  const line = points.map(pair => pair.join(',')).join(' ');
  chartNode(svg, 'polygon', { points: '24,93 ' + line + ' 284,93', fill: 'url(#curve)' });
  chartNode(svg, 'polyline', { points: line, fill: 'none', stroke: '#8bd5ff', 'stroke-width': 2 });
  points.forEach(([x, y], i) => {
    chartNode(svg, 'path', { d: 'M' + x + ' ' + y + 'V93', stroke: '#7398bc', 'stroke-dasharray': '2 3' });
    chartNode(svg, 'circle', { cx: x, cy: y, r: 4, fill: '#112640', stroke: '#a5dcff', 'stroke-width': 2 });
    chartNode(svg, 'text', { x, y: y - 11, fill: 'white', 'font-weight': 700 }, series[i] + '°');
    chartNode(svg, 'text', { x, y: 112, fill: '#b5cbe4' }, hours[i] + ' h');
  });
}

function speed(item) {
  const wind = item?.wind;
  if (!Number.isFinite(wind?.speed)) return null;
  const value = wind.speed + ' km/h ' + (wind.direction || '');
  return wind.gust > 0 ? value + ' · rafales ' + wind.gust + ' km/h' : value;
}

function row(parent, label, values) {
  const line = document.createElement('div');
  line.className = 'metric';
  for (const text of [label, ...values]) {
    const field = document.createElement('span');
    field.textContent = text || 'Non disponible';
    line.append(field);
  }
  parent.append(line);
}

export function detailRow(parent, day, slots) {
  const extra = document.createElement('tr');
  extra.className = 'details';
  const cell = extra.insertCell();
  cell.colSpan = parent.cells.length;
  const content = document.createElement('div');
  content.className = 'detail-content';
  temperatures(content, day);
  const metrics = document.createElement('div');
  metrics.className = 'metrics';
  const items = slots.map(slot => slot.read(day));
  row(metrics, 'Heure de Paris', slots.map(s => s.label));
  row(metrics, 'Vent', items.map(speed));
  row(metrics, 'Risque de précipitations', items.map(t => t?.precipitation && t.precipitation + ' %'));
  row(metrics, 'Limite pluie-neige', items.map(t => {
    if (Number.isFinite(t?.lpn)) return t.lpn.toLocaleString('fr-FR') + ' m';
    return t?.lpn === 'Non pertinent' ? 'Sans objet' : null;
  }));
  content.append(metrics);
  cell.append(content);
  parent.after(extra);
}
