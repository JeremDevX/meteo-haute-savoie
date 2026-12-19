# Météo 74

[Ouvrir le bulletin de Haute-Savoie](https://jeremdevx.github.io/meteo-haute-savoie/) · [Voir la collecte GitHub Actions](https://github.com/JeremDevX/meteo-haute-savoie/actions/workflows/pages.yml)

Le tableau présente les prévisions de 15 communes et stations à **7 h, 10 h, 16 h et 20 h**, en heure de Paris. Choisir **Aujourd’hui** ou **Demain** pour consulter les quatre créneaux. La dernière colonne garde la tendance de l’autre jour. La vue compacte réduit la hauteur des lignes.

Cliquer sur une ligne ou activer son chevron au clavier pour afficher la courbe des températures et le détail du vent, des précipitations et de la limite pluie-neige. Les noms renvoient aux fiches officielles. Le bouton de copie prépare une version texte du jour sélectionné, de la tendance de l’autre jour et de la vigilance.

## Données et fraîcheur

- **Source Météo-France.** GitHub Actions ouvre séparément les [15 fiches](public/places.mjs) avec Chrome via Playwright. Les minima, maxima, le vent du jour et la tendance proviennent de la synthèse journalière après rendu. Les créneaux proviennent des prévisions horaires chargées par les mêmes pages. Pour comparer villes et stations au même instant, le collecteur convertit leurs horodatages UTC en heure de Paris, y compris au changement d’heure. Les heures de consultation figurent sous le tableau.
- **Stations de montagne.** Le collecteur vérifie l’identifiant de la fiche et relève son altitude à chaque édition. À Avoriaz, il sélectionne la station (741911), même si le sommet (741913) apparaît en premier. La synthèse et les heures doivent correspondre à la même altitude. Si le graphique change, les données disponibles de la même fiche prennent le relais. Le tableau et la copie indiquent l’altitude publiée. En cas de changement, les anciens créneaux à une autre altitude sont écartés.
- **Créneaux retirés.** Une prévision passée, déjà consultée le jour même, reste affichée avec son heure de relevé. Une ancienne synthèse du matin ou de l’après-midi ne remplace jamais une heure précise. Si aucun horaire du jour n’est disponible, le tableau privilégie demain et le signale. Les anciennes synthèses restent accessibles sur le jour concerné tant qu’il manque les quatre heures.
- **Vigilance du 74.** Le navigateur consulte la [carte officielle](https://vigilance.meteofrance.fr/fr/haute-savoie) via les [données publiques de Météo-France](https://www.data.gouv.fr/datasets/vigilance-meteorologique) à chaque ouverture et actualisation. La couleur en cours est distincte du maximum journalier et des créneaux futurs. Les créneaux sont ceux de la carte publiée. Les consignes générales sont résumées et les précisions du bulletin départemental sont affichées si disponibles. Pour toute décision de sécurité, vérifier la carte officielle.
- **Limite pluie-neige.** Les altitudes proviennent des créneaux Météo-France. Quand la source renvoie « Non pertinent », la case affiche le ciel et le risque de précipitations publié pour le créneau. Aucune valeur n’est déduite de l’isotherme zéro. Les liens [Vigiciel](https://vigiciel.fr/pluie-neige?g=lpn&modele=arpege) ouvrent la carte ARPÈGE générale aux quatre heures du jour sélectionné, converties en UTC. La carte ne fournit pas les chiffres du tableau.
- **Actualisation.** GitHub Pages sert des fichiers statiques. La [minuterie du VPS](ops/vps/README.md) demande une collecte à la neuvième minute de chaque heure, même si le site est fermé. Le [workflow de secours](.github/workflows/horloge.yml) vérifie à H:19, H:39 et H:59 si une publication manque depuis une heure. GitHub peut retarder ces contrôles et la publication. Le bouton **Actualiser** demande une collecte sans connexion GitHub et suit sa publication. Une demande en cours ou de moins de cinq minutes est partagée entre les visiteurs. Les lectures automatiques du navigateur ne lancent pas de collecte. Un avertissement signale un relevé de plus de 90 minutes ou de la veille. Au-delà de trois heures, les prévisions sont masquées. Les créneaux retirés de la page en cours de journée gardent l’heure de leur dernière lecture du jour. Une donnée inaccessible est signalée par « Non disponible ».

## Lancement local

Avec Node.js 24, Chrome installé et Python 3, exécuter à la racine du dépôt

```sh
npm ci --ignore-scripts
npm test
npm run collect
python -m http.server 8080 --bind 127.0.0.1 --directory public
```

Ouvrir [localhost sur le port 8080](http://127.0.0.1:8080/). Le site utilise seulement HTML, CSS et JavaScript. Playwright sert à la collecte et aux tests. Aucun jeton ni fichier de prévisions ne figure dans Git.

## Publication et entretien

Le [workflow Pages](.github/workflows/pages.yml) teste puis publie uniquement le dossier `public` après collecte. Un envoi sur `main` ou **Actions → Bulletin Haute-Savoie → Run workflow** déclenche une nouvelle lecture. Une panne de collecte totale conserve le déploiement précédent avec sa date. Si une page change, vérifier les sélecteurs dans `collect` et relancer les tests. Les workflows programmés de secours d’un dépôt public peuvent être suspendus par GitHub après 60 jours sans activité. Dans ce cas, réactiver le workflow depuis l’onglet Actions.

Ce tableau de consultation est indépendant de Météo-France et de Vigiciel. Voir les [conditions de réutilisation de Météo-France](https://meteofrance.com/droits-de-reproduction) avant toute rediffusion. Les deux panoramas décoratifs générés par IA alternent à 7 h et 19 h, sans représenter les conditions en temps réel. La police DM Sans est hébergée localement sous [licence SIL OFL 1.1](public/dm-sans-LICENSE.txt).
