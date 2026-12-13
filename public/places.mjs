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
