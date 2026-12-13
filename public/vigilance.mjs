export const VIGILANCE_URL = 'https://vigilance.meteofrance.fr/fr/haute-savoie';
const ARCHIVE = 'https://files.data.gouv.fr/meteofrance/data/vigilance/metropole/';
const NAMES = [
  null, 'Vent', 'Pluie-inondation', 'Orages', 'Crues', 'Neige-verglas',
  'Canicule', 'Grand froid', 'Avalanches', 'Vagues-submersion',
];

// Synthèse des consignes générales de https://vigilance.meteofrance.fr/fr/consequences-conseils
const ADVICE = {
  2: 'Suivez l’évolution de la situation, surtout si votre activité vous expose à ce risque.',
  3: 'Tenez-vous informé de la situation et suivez les conseils de sécurité des autorités.',
  4: 'Vigilance absolue. Suivez régulièrement la situation et respectez impérativement les consignes des autorités.',
};

const paris = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
});

function check(condition) {
  if (!condition) throw new Error('Carte de vigilance 74 absente, périmée ou incohérente.');
}

function asTime(utc) {
  check(typeof utc === 'string' && /(?:Z|\+00:00)$/.test(utc) && Number.isFinite(Date.parse(utc)));
  return Date.parse(utc);
}

function parisHour(time) {
  const { year, month, day, hour } = Object.fromEntries(
    paris.formatToParts(time).map(part => [part.type, part.value]),
  );
  return year + month + day + hour;
}

// Deux éditions au minimum à 06 h et 16 h locales. Tolérance de 15 min pour la diffusion.
function latestEdition(now) {
  const cutoff = now - 15 * 60_000;
  const current = parisHour(cutoff);
  const hour = Number(current.slice(-2));
  if (hour >= 16) return current.slice(0, 8) + '16';
  if (hour >= 6) return current.slice(0, 8) + '06';
  return parisHour(cutoff - 12 * 3_600_000).slice(0, 8) + '16';
}

function slotsFor(item, begin, end) {
  const id = item.phenomenon_id;
  const level = item.phenomenon_max_color_id;
  const slots = item.timelaps_items;
  check(/^[1-9]$/.test(id) && [1, 2, 3, 4].includes(level) && Array.isArray(slots));

  // Les crues ont une couleur départementale sans chronologie dans le format V6.
  const timingKnown = slots.length > 0;
  if (!timingKnown) check(id === '4');
  const ranges = timingKnown ? slots : [{ begin_time: begin, end_time: end, color_id: level }];
  const alerts = [];
  let cursor = asTime(begin);
  let maximum = 1;
  for (const { begin_time: start, end_time: stop, color_id: color } of ranges) {
    check(asTime(start) === cursor && asTime(stop) > cursor && [1, 2, 3, 4].includes(color));
    cursor = asTime(stop);
    maximum = Math.max(maximum, color);
    if (color > 1) {
      alerts.push({
        name: NAMES[id], level: color, start, end: stop, timingKnown,
        advice: [ADVICE[color]], sectors: [], bulletin: [],
      });
    }
  }
  check(cursor === asTime(end) && maximum === level);
  return alerts;
}

function parseMap(product, now) {
  check(product?.domain_id === 'FRA' && product.type_cdp === 'cdp_carte_externe');
  const issuedAt = product.update_time;
  check(asTime(issuedAt) <= now && parisHour(asTime(issuedAt)) >= latestEdition(now));
  const alerts = [];
  let dayLevel;
  let validUntil;

  for (const period of product.periods) {
    const begin = period.begin_validity_time;
    const end = period.end_validity_time;
    check(asTime(begin) < asTime(end));
    if (validUntil) check(asTime(validUntil) === asTime(begin));
    validUntil = end;
    const area = period.timelaps.domain_ids.find(zone => zone.domain_id === '74');
    check(area?.phenomenon_items?.length);
    const peak = Math.max(...area.phenomenon_items.map(item => item.phenomenon_max_color_id));
    check(peak === area.max_color_id);
    if (asTime(begin) <= now && now < asTime(end)) dayLevel = peak;
    for (const item of area.phenomenon_items) {
      for (const alert of slotsFor(item, begin, end)) {
        const previous = alerts.find(a => a.name === alert.name && a.end === alert.start);
        if (previous?.level === alert.level && previous.timingKnown === alert.timingKnown) {
          previous.end = alert.end;
        } else {
          alerts.push(alert);
        }
      }
    }
  }
  check(dayLevel);
  const remaining = alerts.filter(a => asTime(a.end) > now);
  remaining.sort((a, b) => asTime(a.start) - asTime(b.start) || b.level - a.level);
  const active = remaining.filter(a => asTime(a.start) <= now);
  const level = Math.max(1, ...active.map(a => a.level));
  return { issuedAt, validUntil, level, dayLevel, alerts: remaining };
}

async function read(url, signal) {
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Vigilance Météo-France indisponible (HTTP ${res.status}).`);
  const text = await res.text();
  check(text.length <= 4_000_000);
  return text;
}

async function latestMap(now, signal) {
  let newestFolder;
  const currentTime = new Date(now).toISOString().slice(11, 19).replaceAll(':', '');
  // L'archive est classée en UTC. Avant la première publication, J1 de la veille fait foi.
  for (const time of [now, now - 86_400_000]) {
    const date = new Date(time).toISOString().slice(0, 10).replaceAll('-', '/');
    const day = ARCHIVE + date + '/';
    const index = await read(day, signal);
    if (!index || index.includes('No Files Available for Listing')) continue;
    const folders = [...index.matchAll(/href="(?:[^"]*\/)?(\d{6})\/"/g)].map(m => m[1]);
    check(folders.length);
    for (const folder of folders.sort().reverse()) {
      if (time === now && folder > currentTime) continue;
      const base = day + folder + '/';
      newestFolder ??= base;
      // Certaines publications ne contiennent qu'une mise à jour du bulletin de suivi.
      const json = await read(base + 'CDP_CARTE_EXTERNE.json', signal);
      if (json !== null) return { map: parseMap(JSON.parse(json).product, now), newestFolder };
    }
  }
  throw new Error('Aucune carte de vigilance récente.');
}

// Le bulletin départemental apporte les précisions locales si le phénomène est suivi.
function addBulletin(map, product, now) {
  check(product?.type_cdp === 'cdp_textes' && product.domain_id === 'FRA');
  check(asTime(product.update_time) <= now && asTime(product.update_time) >= asTime(map.issuedAt) - 60_000);
  const area = product.text_bloc_items.find(b => b.domain_id === '74' && b.bloc_id === 'BULLETIN_DEPARTEMENTAL');
  const followup = area?.bloc_items.find(item => item.id === 'DEP_SUIVI');
  for (const item of followup?.text_items ?? []) {
    for (const alert of map.alerts.filter(a => a.name === NAMES[item.hazard_code])) {
      for (const term of item.term_items) {
        if (Number(term.risk_code) !== alert.level || asTime(term.end_time) <= asTime(alert.start)
            || asTime(term.start_time) >= asTime(alert.end)) continue;
        for (const section of term.subdivision_text) {
          const lines = section.text.filter(line => typeof line === 'string' && line.trim());
          if (lines.length) alert.bulletin.push([section.bold_text, ...lines].join(' ').trim());
        }
      }
    }
  }
}

export async function fetchVigilance({ signal, now = new Date() } = {}) {
  const timeout = AbortSignal.timeout(12_000);
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const { map, newestFolder } = await latestMap(+now, deadline);
  if (map.alerts.some(a => a.level >= 3)) {
    try {
      const text = await read(newestFolder + 'CDP_TEXTES_VIGILANCE.json', deadline);
      if (text) addBulletin(map, JSON.parse(text).product, +now);
    } catch (error) {
      signal?.throwIfAborted();
      // Conserver l'alerte de la carte même si le bulletin complémentaire est inaccessible.
      console.warn('Bulletin de suivi de vigilance indisponible.', error);
    }
  }
  return map;
}
