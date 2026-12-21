#!/bin/bash
# Start the isolated Grafana instance as the Pi account that owns its files.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $EUID == 0 ]]; then
    echo "Run as the normal Pi account. Only Docker commands use sudo." >&2
    exit 1
fi

umask 077
private="$HOME/.config/home-bridge-grafana"
mkdir -p "$private/data"
chmod 700 "$private" "$private/data"
if [[ ! -e "$private/admin-password" ]]; then
    python3 -c 'import secrets; print(secrets.token_urlsafe(32))' > "$private/admin-password"
fi
test -s "$private/admin-password"
chmod 600 "$private/admin-password"
printf 'GRAFANA_UID=%s\nGRAFANA_GID=%s\nGRAFANA_PRIVATE_DIR=%s\n' \
    "$(id -u)" "$(id -g)" "$private" > "$private/compose.env"
compose=(docker compose --env-file "$private/compose.env" -f compose.grafana.yaml)
"${compose[@]}" config --quiet
sudo "${compose[@]}" up -d grafana

# Docker can accept connections before Grafana finishes database migrations.
python3 - <<'CHECK'
import json
from http.client import HTTPException
from time import monotonic, sleep
from urllib.request import ProxyHandler, build_opener

startup_seconds = 120
deadline = monotonic() + startup_seconds
client = build_opener(ProxyHandler({}))
while monotonic() < deadline:
    try:
        with client.open("http://127.0.0.1:3000/api/health", timeout=3) as response:
            health = json.load(response)
        if health.get("database") == "ok":
            print("Grafana", health["version"], "database ok")
            break
    except (OSError, HTTPException, ValueError):
        pass
    sleep(2)
else:
    raise SystemExit("Grafana did not become ready within two minutes. Check the Grafana service logs.")
CHECK
