# Actualisation sur le VPS

À H:09, même si personne ne consulte le site, `meteo74.timer` exécute `meteo74.service`. Le service et le bouton public appellent le même relais local. Il ne peut demander que le workflow `pages.yml` sur `main`. Les prévisions sont collectées et publiées par GitHub Actions, jamais par le VPS.

Le relais traite une demande à la fois, vérifie les exécutions GitHub et partage le même identifiant entre les visiteurs. Il garde les réponses 15 secondes pour limiter les appels à GitHub. Après un lancement, il attend au moins cinq minutes avant de pouvoir en demander un autre. Une collecte en cours est réutilisée même au-delà de cinq minutes. Une demande récente en échec entraîne une réponse HTTP 429. Les lancements directs depuis GitHub et les envois sur `main` restent indépendants. GitHub sérialise les publications.

## Installation et mise à jour

Prérequis : Debian 12 ou équivalent, systemd, Python 3, curl, certificats racines, accès HTTPS sortant à GitHub et Caddy 2 avec un certificat public valide. Le relais écoute uniquement sur `127.0.0.1:7474`.

1. Créer un [jeton à permissions fines](https://github.com/settings/personal-access-tokens/new?name=Meteo74-VPS&target_name=JeremDevX&actions=write) limité à **JeremDevX/meteo-haute-savoie**, avec **Actions → Read and write** et les métadonnées en lecture. Noter l’expiration.
2. Sur le VPS, à la racine du dépôt, exécuter `sudo bash ops/vps/install.sh` et coller le jeton à l’invite masquée. Une mise à jour préserve le jeton. Le fichier `/etc/meteo74/github-token` reste accessible uniquement à root. systemd l’ouvre pour le relais. Pour renouveler le jeton, remplacer sa seule ligne avec `sudoedit /etc/meteo74/github-token`, puis exécuter `sudo systemctl restart meteo74-api.service`.
3. Dans le bloc HTTPS du site servi par Caddy, ajouter une seule ligne avant le traitement par défaut : `import /usr/local/lib/meteo74/meteo74.caddy`. Sauvegarder la configuration, la valider avec `caddy validate`, puis la recharger ou redémarrer Caddy si son interface d’administration est désactivée. Si l’adresse change, adapter aussi `public/refresh.mjs`, la politique de sécurité de `public/index.html` et les tests.

Seul un POST vide vers `/meteo74/actualiser` est attendu. Caddy vérifie l’origine Pages pour les navigateurs et ne transmet ni cookie ni autorisation. L’origine n’authentifie pas les clients : la limitation est globale, côté serveur. Aucun jeton n’est envoyé au navigateur.

## Vérification et arrêt

```sh
python3 -B ops/vps/test_dispatch.py -v
systemctl list-timers meteo74.timer --no-pager
sudo systemctl start meteo74.service
sudo journalctl -u meteo74.service -u meteo74-api.service -n 15 --no-pager
```

La commande de démarrage demande une vraie collecte. Vérifier son identifiant dans [GitHub Actions](https://github.com/JeremDevX/meteo-haute-savoie/actions/workflows/pages.yml), puis le champ `runId` du [bulletin](https://jeremdevx.github.io/meteo-haute-savoie/bulletin.json). En cas d’erreur du service horaire, systemd réessaie jusqu’à deux fois à trois minutes d’intervalle. La minuterie rattrape une échéance manquée après un arrêt. Le workflow `horloge.yml` reste indépendant du VPS et utilise le jeton de son propre job.

Pour arrêter le relais, retirer l’import Caddy, valider et recharger sa configuration, puis exécuter `sudo systemctl disable --now meteo74.timer meteo74-api.service`. Révoquer le jeton GitHub s’il ne doit plus servir. L’arrêt du VPS ne désactive pas le secours GitHub.
