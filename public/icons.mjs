// Les libellés complets restent lisibles même si aucun dessin ne correspond.
const gradient = (id, top, bottom) =>
  '<linearGradient id="' + id + '" x2="0" y2="1"><stop stop-color="' + top +
  '"/><stop offset="1" stop-color="' + bottom + '"/></linearGradient>';

document.body.insertAdjacentHTML('afterbegin', '<svg aria-hidden="true" width="0" height="0" style="position:absolute"><defs>'
  + gradient('curve', '#6bcaff45', '#6bcaff02')
  + gradient('silver', '#ffffff', '#9cbce2') + gradient('gold', '#ffec9c', '#ffa424')
  + gradient('moon', '#fff7de', '#b8bcff') + gradient('grey', '#adc3de', '#748ba9') + '</defs></svg>');

const sun = '<g stroke="#ffca55" stroke-width="1.8" stroke-linecap="round">'
  + '<path d="M16 3v2m0 22v2M3 16h2m22 0h2M6.8 6.8l1.5 1.5m15.4 15.4 1.5 1.5M6.8 25.2l1.5-1.5M23.7 8.3l1.5-1.5"/>'
  + '<circle cx="16" cy="16" r="7.6" fill="url(#gold)" stroke="none"/></g>';
const cloud = '<path fill="url(#silver)" d="M8 26a6 6 0 0 1-.2-12 8.4 8.4 0 0 1 16.4 1.5A5.3 5.3 0 1 1 25 26Z"/>';
const back = '<g transform="translate(6 -1) scale(.8)">' + cloud.replace('silver', 'grey') + '</g>';
const rays = '<g transform="translate(8 -1) scale(.78)">' + sun + '</g>';
const moon = '<path fill="url(#moon)" d="M22 4A12 12 0 1 0 29 21 13 13 0 0 1 22 4Z"/>'
  + '<path fill="#fff1ba" d="m8 2 1.1 3.1L12 6 9.1 7 8 10 7 7 4 6 7 5Z" transform="translate(17 3)"/>';
const crescent = '<g transform="translate(9 -1) scale(.75)">' + moon + '</g>';
const rain = '<path d="m9 23-2 4m9-4-3 6m10-6-2 4" stroke="#61bcff" stroke-width="2.4" stroke-linecap="round"/>';
const snow = '<path d="M16 20v11m-5-8 10 5m0-5-10 5M6 24v.8M26 24v.8" stroke="#96dfff" stroke-width="2" stroke-linecap="round"/>';
const storm = '<path d="M15 18h6l-4 5h4L11 32l3-7h-3Z" fill="#ffca55"/>';
const mist = '<path d="M3 19h23M8 24h21M3 29h18" stroke="#cbdae9" stroke-width="2.4" stroke-linecap="round"/>';

function drawing(label, night) {
  const text = label.toLowerCase();
  const partial = /[eé]clairci|peu nuageux|partiellement|variables?|alternance|voil/.test(text);
  const drops = /orag/.test(text) ? storm : /neig|gr[eê]le|gr[eé]sil/.test(text) ? snow
    : /brume|brouillard/.test(text) ? mist : /plui|averse|bruine|crachin/.test(text) ? rain : '';
  const light = night ? crescent : rays;
  if (drops) return '<g transform="translate(0 -5)">' + (partial ? light : '') + cloud + '</g>' + drops;
  if (partial) {
    const size = text.includes('peu') ? '.69' : '.86';
    return light + '<g transform="translate(0 5) scale(' + size + ')">' + cloud + '</g>';
  }
  if (/nuage|couvert|gris/.test(text)) return back + cloud;
  if (/soleil|ensoleill|d[eé]gag[eé]|clair|beau temps|nuit/.test(text)) return night ? moon : sun;
  return '';
}

export function weatherIcon(label, night = false) {
  const body = drawing(label, night);
  if (!body) return '';
  return '<svg class="weather" viewBox="0 0 32 32" aria-hidden="true">' + body + '</svg>';
}

const horizon = '<path d="M2 19h20M6 22h12M3 15H1m20 0h2M4 7l2 2m12 0 2-2"/>';
const halfSun = '<path d="M6 16a6 6 0 1 1 12 0"/>';
const smallSun = '<circle cx="12" cy="12" r="4.6"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>';
const symbols = [
  horizon + halfSun + '<path d="M12 7V1m-3 3 3-3 3 3"/>',
  smallSun,
  '<g transform="translate(0 1)">' + halfSun + '<path d="M1 16h22M4 20h12M12 3v3M3 7l3 2m12 0 3-2"/></g>',
  '<path d="M20 15a9.3 9.3 0 0 1-11-12A9.5 9.5 0 1 0 20 15Z"/><path d="M17 2v6m-3-3h6m1 4v3m-1.5-1.5h3"/>',
];

export function periodIcon(index) {
  return '<svg class="icon hour-icon" aria-hidden="true" viewBox="0 0 24 24">' + symbols[index] + '</svg>';
}

export function windIcon(direction) {
  const points = 'N NNE NE ENE E ESE SE SSE S SSO SO OSO O ONO NO NNO'.split(' ');
  const index = points.indexOf(direction);
  const arrow = index < 0
    ? '<path d="M2 8h10a3 3 0 1 0-3-3M1 12h18a3 3 0 1 0-3-3M4 16h9a3 3 0 1 1-3 3"/>'
    : '<path transform="rotate(' + (index * 22.5 + 180) + ' 12 12)" fill="currentColor" d="M12 2 20 21 12 17 4 21Z"/>';
  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">' + arrow + '</svg>';
}
