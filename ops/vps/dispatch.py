"""Déclenche uniquement le workflow Pages. La collecte reste sur GitHub."""
import json
import os
import sys
from datetime import datetime, timezone
from http.client import HTTPSConnection
from pathlib import Path

WORKFLOW = "/repos/JeremDevX/meteo-haute-savoie/actions/workflows/pages.yml"


def request(token, method, path, body=None):
    headers = {
        "User-Agent": "meteo74-horaire",
        "Authorization": "Bearer " + token,
        "X-GitHub-Api-Version": "2026-03-10",
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json",
    }
    # Aucun suivi de redirection avec le jeton, aucun corps de réponse dans les logs.
    connection = HTTPSConnection("api.github.com", timeout=15)
    try:
        connection.request(method, WORKFLOW + path, body=body, headers=headers)
        response = connection.getresponse()
        if response.status == 204 and method == "POST":
            return {}
        if response.status != 200:
            sys.exit(f"GitHub {method} HTTP {response.status}")
        return json.load(response)
    finally:
        connection.close()


def dispatch(token, now, *, backup=False):
    # Le VPS déclenche à H+09. Le secours attend un cycle complet.
    minimum = 60 if backup else 10
    runs = request(token, "GET", "/runs?branch=main&per_page=30")["workflow_runs"]
    for run in runs:
        if run["status"] != "completed":
            return "Collecte déjà en cours ou en attente."
        started = datetime.fromisoformat(run["created_at"].replace("Z", "+00:00"))
        if (now - started).total_seconds() < minimum * 60 and run["conclusion"] == "success":
            return f"Collecte réussie il y a moins de {minimum} minutes."
    result = request(token, "POST", "/dispatches", b'{"ref":"main"}')
    return "Demande acceptée par GitHub. " + str(result.get("workflow_run_id", ""))


if __name__ == "__main__":
    try:
        backup = sys.argv[1:] == ["--secours"]
        if backup:
            token = os.environ["GH_TOKEN"]
        elif len(sys.argv) == 1:
            token = (Path(os.environ["CREDENTIALS_DIRECTORY"]) / "github-token").read_text().strip()
        else:
            sys.exit("Option inconnue.")
        if not token or not token.isascii() or not token.isprintable():
            sys.exit("Jeton absent ou invalide.")
        print(dispatch(token, datetime.now(timezone.utc), backup=backup))
    except Exception as error:
        # Certaines exceptions HTTP peuvent contenir les en-têtes de la requête.
        sys.exit(f"Échec du déclenchement ({type(error).__name__}).")
