"""Déclenche uniquement le workflow Pages. La collecte reste sur GitHub."""
import json
import os
import sys
import time
from datetime import datetime, timezone
from http.client import HTTPSConnection
from http.server import BaseHTTPRequestHandler, HTTPServer

WORKFLOW = "/repos/JeremDevX/meteo-haute-savoie/actions/workflows/pages.yml"
COOLDOWN = 300


def request(token, method, path, body=None):
    headers = {
        "User-Agent": "meteo74-horaire",
        "Authorization": "Bearer " + token,
        "X-GitHub-Api-Version": "2026-03-10",
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json",
    }
    # Aucun suivi de redirection avec le jeton, aucun corps de réponse dans les logs.
    connection = HTTPSConnection("api.github.com", timeout=10)
    try:
        connection.request(method, WORKFLOW + path, body=body, headers=headers)
        response = connection.getresponse()
        if response.status != 200:
            raise RuntimeError(f"GitHub {method} HTTP {response.status}")
        return json.load(response)
    finally:
        connection.close()


def result(state, run_id):
    if type(run_id) is not int or run_id < 1:
        raise ValueError("Identifiant GitHub invalide")
    return {"state": state, "runId": str(run_id)}


def dispatch(token, now, *, backup=False, allow_start=True):
    # Le VPS déclenche à H+09. Le secours attend un cycle complet.
    runs = request(token, "GET", "/runs?branch=main&per_page=30")["workflow_runs"]
    for run in runs:
        if run["status"] != "completed":
            return result("running", run["id"])
    for run in runs:
        started = datetime.fromisoformat(run["created_at"].replace("Z", "+00:00"))
        age = (now - started).total_seconds()
        if age < (3600 if backup else COOLDOWN) and run["conclusion"] == "success":
            return result("recent", run["id"])
        if age < COOLDOWN:
            return None
    if not allow_start:
        return None
    response = request(token, "POST", "/dispatches", b'{"ref":"main"}')
    return result("started", response["workflow_run_id"])


class Relay(HTTPServer):
    # Le serveur séquentiel sérialise les clics et le timer, y compris avant
    # que GitHub référence la nouvelle exécution dans son historique.
    next_check = 0
    next_launch = 0

    def refresh(self):
        if time.monotonic() < self.next_check:
            return self.cached
        try:
            run = dispatch(self.token, datetime.now(timezone.utc),
                           allow_start=time.monotonic() >= self.next_launch)
            if run is None:
                self.cached = 429, {}
            elif run["state"] == "started":
                self.cached = 200, {**run, "state": "running"}
                self.next_check = time.monotonic() + 15
                self.next_launch = time.monotonic() + COOLDOWN
                return 202, run
            else:
                self.cached = 200, run
        except Exception as error:
            # Certaines exceptions HTTP peuvent contenir les en-têtes de la requête.
            print(f"Échec du déclenchement ({type(error).__name__}).", file=sys.stderr)
            self.cached = 503, {}
        self.next_check = time.monotonic() + 15
        return self.cached


class Handler(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *args):
        # Ni URL utilisateur ni en-têtes dans le journal.
        pass

    def do_POST(self):
        if self.path != "/meteo74/actualiser" or self.headers.get("Content-Length", "0") != "0":
            self.send_error(400)
            return
        status, data = self.server.refresh()
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    backup = sys.argv[1:] == ["--secours"]
    if not backup and len(sys.argv) != 1:
        sys.exit("Option inconnue.")
    token = os.environ["GH_TOKEN"] if backup else sys.stdin.readline().strip()
    if not token or not token.isascii() or not token.isprintable():
        sys.exit("Jeton absent ou invalide.")
    if backup:
        print(dispatch(token, datetime.now(timezone.utc), backup=True))
    else:
        with Relay(("127.0.0.1", 7474), Handler) as server:
            server.token = token
            server.serve_forever()
