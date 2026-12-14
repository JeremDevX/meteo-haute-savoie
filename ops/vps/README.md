# Déclenchement horaire depuis le VPS

Le VPS demande à GitHub de lancer `pages.yml` sur `main` à la 9ᵉ minute de chaque heure. GitHub Actions collecte les prévisions et publie le site. Le VPS n’a besoin ni de navigateur ni de port entrant.

## Installation

Prévoir Debian 11+ ou Ubuntu 22.04+ avec systemd 247+, Python 3, certificats racines et accès HTTPS sortant à `api.github.com`. Le workflow doit déjà accepter `workflow_dispatch` sur `main`. Garder une seule minuterie active pour ce dépôt.

1. Créer un [jeton GitHub à permissions fines](https://github.com/settings/personal-access-tokens/new) limité à `JeremDevX/meteo-haute-savoie`, avec **Actions → Read and write**. Choisir une expiration et prévoir son renouvellement.
2. Sur le VPS, à la racine du dépôt, exécuter la commande suivante. Coller le jeton à l’invite masquée.

```sh
sudo bash ops/vps/install.sh
```

Le script active la minuterie au démarrage et affiche la prochaine échéance. Relancer la commande pour mettre à jour le service. Le secret reste dans `/etc/meteo74/github-token`, accessible à root uniquement. systemd le transmet au service par `LoadCredential`. Une réinstallation préserve le jeton. Pour le remplacer, utiliser `sudoedit /etc/meteo74/github-token` et conserver une seule ligne.

## Vérification

Ces commandes lancent une vraie demande et affichent les journaux.

```sh
sudo systemctl start meteo74.service
sudo journalctl -u meteo74.service -n 10 --no-pager
systemctl list-timers meteo74.timer --no-pager
```

Le service ignore un lancement si une exécution est en cours, en attente ou si une exécution réussie a commencé il y a moins de dix minutes. Une demande acceptée reste à vérifier dans [GitHub Actions](https://github.com/JeremDevX/meteo-haute-savoie/actions/workflows/pages.yml). Le VPS ne suit pas le résultat de la collecte. Une demande manuelle simultanée peut encore survenir entre le contrôle et l’envoi.

En cas d’erreur d’appel, systemd réessaie jusqu’à deux fois à trois minutes d’intervalle. Après un arrêt du VPS, il rattrape une échéance manquée. Pour tester hors ligne sans jeton, exécuter `python3 -B ops/vps/test_dispatch.py -v`.

## Désactivation

```sh
sudo systemctl disable --now meteo74.timer
sudo systemctl stop meteo74.service
```

Le jeton reste sur le VPS. S’il ne doit plus servir, le révoquer dans les paramètres GitHub.
