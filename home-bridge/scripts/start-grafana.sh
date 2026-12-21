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
python3 scripts/mobile-dashboards.py
compose=(docker compose --env-file "$private/compose.env" -f compose.grafana.yaml)
"${compose[@]}" config --quiet
sudo "${compose[@]}" up -d grafana

# Check readiness inside Grafana so the host needs no published HTTP port.
for attempt in {1..60}; do
    if sudo "${compose[@]}" exec -T grafana wget -T 3 -qO- http://127.0.0.1:3000/api/health 2>/dev/null |
        python3 -c 'import json, sys
health = json.loads(sys.stdin.read() or "{}")
if health.get("database") != "ok":
    sys.exit(1)
print("Grafana", health["version"], "database ok")'; then
        exit 0
    fi
    sleep 2
done
echo "Grafana did not become ready. Check the Grafana service logs." >&2
exit 1
