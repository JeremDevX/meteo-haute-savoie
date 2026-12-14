// Échéances en heure de Paris, communes au collecteur et aux deux vues.
export const hours = ['07', '10', '16', '20'];
export const periods = ['Début de matinée', 'Fin de matinée', 'Après-midi', 'Soirée'];
export const dayNames = ['Aujourd’hui', 'Demain'];

const town = (name, path) => ({
  name, url: 'https://meteofrance.com/previsions-meteo-france/' + path,
});
const station = (name, path, altitude) => ({
  name, url: 'https://meteofrance.com/meteo-montagne/' + path, altitude,
});

export const places = [
  town('Les Gets', 'les-gets/74260'),
  station('Avoriaz', 'avoriaz/741911', 1800),
  town('Morzine', 'morzine/74110'),
  town('Cluses', 'cluses/74300'),
  town('Thyez', 'thyez/74300'),
  town('Verchaix', 'verchaix/74440'),
  town('Morillon', 'morillon/74440'),
  town('Saint-Jean-d’Aulps', 'saint-jean-d-aulps/74430'),
  town('Le Biot', 'le-biot/74430'),
  town('Essert-Romand', 'essert-romand/74110'),
  town('Taninges', 'taninges/74440'),
  town('Saint-Sigismond', 'saint-sigismond/74300'),
  town('Châtillon-sur-Cluses', 'chatillon-sur-cluses/74300'),
  station('Les Carroz', 'les-carroz-d-araches/740142', 1140),
  station('Praz de Lys', 'praz-de-lys-sommand/741831', 1500),
];

export const paris = (date, options) => new Date(date).toLocaleString('fr-FR', {
  timeZone: 'Europe/Paris', ...options,
});

export function datesFrom(now) {
  const today = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  return [0, 1, 2].map(n => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10));
}

// À ces quatre heures, le décalage d’été ou d’hiver est déjà établi à Paris.
export function mapLink(day, hour) {
  const noon = new Date(day + 'T12:00:00Z');
  const offset = Number(paris(noon, { hour: '2-digit', minute: '2-digit' }).slice(0, 2)) - 12;
  const utc = String(Number(hour) - offset).padStart(2, '0');
  return 'https://vigiciel.fr/pluie-neige?g=lpn&modele=arpege&t=' + day + 'T' + utc + ':00:00Z';
}
