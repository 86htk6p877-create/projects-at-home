#!/bin/bash
# Run after start-grafana.sh. Validate the scrape configuration before cutover.
set -euo pipefail
cd "$(dirname "$0")/.."
settings="$HOME/.config/home-bridge-grafana/compose.env"
if [[ $EUID == 0 || ! -r "$settings" ]]; then
    echo "Use the Pi account that initialized Grafana with scripts/start-grafana.sh." >&2
    exit 1
fi
compose=(docker compose --env-file "$settings" -f compose.grafana.yaml)
"${compose[@]}" config --quiet
sudo "${compose[@]}" run --rm --no-deps --entrypoint /bin/promtool prometheus \
    check config /etc/prometheus/prometheus.yml
sudo "${compose[@]}" up -d prometheus
# Wait for an actual successful self-scrape before starting the Grafana update.
for attempt in {1..30}; do
    result=$(sudo "${compose[@]}" exec -T prometheus /bin/promtool query instant \
        http://localhost:9090 'up{job="prometheus"} == 1' 2>/dev/null) || result=""
    if [[ "$result" == *'job="prometheus"'* ]]; then
        echo "Prometheus self-scrape succeeded."
        bash scripts/start-grafana.sh
        exit 0
    fi
    sleep 2
done
echo "No successful self-scrape within the startup window. Check Prometheus logs." >&2
exit 1
