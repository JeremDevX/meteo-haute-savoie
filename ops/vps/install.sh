#!/usr/bin/env bash
set +x
set -euo pipefail
cd -- "$(dirname -- "$0")"

if (( EUID != 0 )); then
  echo "Utiliser sudo bash ops/vps/install.sh" >&2
  exit 1
fi
test -x /usr/bin/python3 || { echo "Python 3 requis." >&2; exit 1; }
test -x /usr/bin/curl || { echo "curl requis." >&2; exit 1; }
version=$(systemctl --version | awk 'NR==1 { print $2 }')
(( version >= 247 )) || { echo "systemd 247 ou ultérieur requis." >&2; exit 1; }

install -d -o root -g root -m 0700 /etc/meteo74
secret=/etc/meteo74/github-token
if [[ ! -e $secret && ! -L $secret ]]; then
  IFS= read -rs -p "Jeton GitHub limité au dépôt météo (Actions en écriture) : " token
  printf '\n'
  [[ $token =~ ^[[:graph:]]+$ ]] || { echo "Jeton vide ou invalide." >&2; exit 1; }
  (umask 077; set -C; printf '%s\n' "$token" > "$secret")
  unset token
fi
[[ -f $secret && ! -L $secret && -s $secret ]] || { echo "Vérifier $secret" >&2; exit 1; }
chown root:root "$secret"
chmod 0600 "$secret"

install -d -m 0755 /usr/local/lib/meteo74
install -m 0644 dispatch.py meteo74.caddy /usr/local/lib/meteo74/
install -m 0644 meteo74-api.service meteo74.service meteo74.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable meteo74-api.service meteo74.timer
systemctl restart meteo74-api.service
systemctl start meteo74.timer
systemctl list-timers meteo74.timer --no-pager
