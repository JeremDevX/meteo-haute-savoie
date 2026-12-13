// Les libellés complets restent lisibles même si aucun dessin ne correspond.
const gradient = (id, top, bottom) =>
  '<linearGradient id="' + id + '" x2="0" y2="1"><stop stop-color="' + top +
  '"/><stop offset="1" stop-color="' + bottom + '"/></linearGradient>';

document.body.insertAdjacentHTML('afterbegin', '<svg aria-hidden="true" width="0" height="0" style="position:absolute"><defs>'
  + gradient('silver', '#f7fbff', '#a6bfe1') + gradient('gold', '#ffe58c', '#ffad34')
  + gradient('grey', '#adc3de', '#748ba9') + '</defs></svg>');

const sun = '<g stroke="#ffca55" stroke-width="1.8" stroke-linecap="round">'
  + '<path d="M16 3v2m0 22v2M3 16h2m22 0h2M6.8 6.8l1.5 1.5m15.4 15.4 1.5 1.5M6.8 25.2l1.5-1.5M23.7 8.3l1.5-1.5"/>'
  + '<circle cx="16" cy="16" r="7.6" fill="url(#gold)" stroke="none"/></g>';
const cloud = '<path fill="url(#silver)" d="M8 26a6 6 0 0 1-.2-12 8.4 8.4 0 0 1 16.4 1.5A5.3 5.3 0 1 1 25 26Z"/>';
const back = '<g transform="translate(6 -1) scale(.8)">' + cloud.replace('silver', 'grey') + '</g>';
const rays = '<g transform="translate(8 -1) scale(.78)">' + sun + '</g>';
const rain = '<path d="m9 23-2 4m9-4-3 6m10-6-2 4" stroke="#61bcff" stroke-width="2.4" stroke-linecap="round"/>';
const snow = '<path d="M16 20v11m-5-8 10 5m0-5-10 5M6 24v.8M26 24v.8" stroke="#96dfff" stroke-width="2" stroke-linecap="round"/>';
const storm = '<path d="M15 18h6l-4 5h4L11 32l3-7h-3Z" fill="#ffca55"/>';
const mist = '<path d="M3 19h23M8 24h21M3 29h18" stroke="#cbdae9" stroke-width="2.4" stroke-linecap="round"/>';

function drawing(label) {
  const text = label.toLowerCase();
  const partial = /[eé]clairci|peu nuageux|partiellement|variables?|alternance|voil/.test(text);
  const drops = /orag/.test(text) ? storm : /neig|gr[eê]le|gr[eé]sil/.test(text) ? snow
    : /brume|brouillard/.test(text) ? mist : /plui|averse|bruine|crachin/.test(text) ? rain : '';
  if (drops) return '<g transform="translate(0 -5)">' + (partial ? rays : '') + cloud + '</g>' + drops;
  if (partial) {
    const size = text.includes('peu') ? '.69' : '.86';
    return rays + '<g transform="translate(0 5) scale(' + size + ')">' + cloud + '</g>';
  }
  if (/nuage|couvert|gris/.test(text)) return back + cloud;
  if (/soleil|ensoleill|d[eé]gag[eé]|clair|beau temps/.test(text)) return sun;
  return '';
}

export function weatherIcon(label) {
  const body = drawing(label);
  if (!body) return '';
  return '<svg class="weather" viewBox="0 0 32 32" aria-hidden="true">' + body + '</svg>';
}

export function windIcon(direction) {
  const points = 'N NNE NE ENE E ESE SE SSE S SSO SO OSO O ONO NO NNO'.split(' ');
  const index = points.indexOf(direction);
  const arrow = index < 0
    ? '<path d="M2 8h10a3 3 0 1 0-3-3M1 12h18a3 3 0 1 0-3-3M4 16h9a3 3 0 1 1-3 3"/>'
    : '<path transform="rotate(' + (index * 22.5 + 180) + ' 12 12)" fill="currentColor" d="M12 2 20 21 12 17 4 21Z"/>';
  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">' + arrow + '</svg>';
}
