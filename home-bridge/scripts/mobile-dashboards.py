"""Generate phone layouts from the desktop panels without duplicating queries in Git."""

import json
from pathlib import Path

DASHBOARDS = Path(__file__).resolve().parents[1] / "monitoring" / "dashboards"
VIEWS = ("overview", "activity", "system")
GRID_WIDTH = 24
NAV_HEIGHT = 4
HEIGHTS = {"stat": 3, "bargauge": 3, "gauge": 5, "timeseries": 7}


def navigation(view: str, top: int, panel_id: int) -> dict:
    """Keep the active tab visible and preserve kiosk mode across page changes."""
    tabs = []
    for name in VIEWS:
        colors = ("#83dbca", "#102c2a") if name == view else ("#23364b", "#f4f8ff")
        layout = ("display:flex;flex-grow:1;flex-basis:0;align-items:center;"
                  "justify-content:center;min-height:64px;padding:20px 0;"
                  "box-sizing:border-box;line-height:24px;font-size:15px")
        style = (f"{layout};background-color:{colors[0]};color:{colors[1]};"
                 "text-align:center;font-weight:bold;border-radius:8px;text-decoration:none")
        tabs.append(f'<a href="/d/bridge-phone-{name}/mobile?kiosk" '
                    f'style="{style}">{name.title()}</a>')
    content = " ".join(tabs)
    content = f'<div style="display:flex;gap:8px">{content}</div>'
    return {
        "id": panel_id, "type": "text", "title": "", "transparent": True,
        "gridPos": {"x": 0, "y": top, "w": GRID_WIDTH, "h": NAV_HEIGHT},
        "options": {"mode": "html", "content": content}
    }


def mobile_dashboard(view: str) -> dict:
    """Stack panels in a single column with the two live timers near the top."""
    model = json.loads((DASHBOARDS / f"{view}.json").read_text())
    model["uid"] = f"bridge-phone-{view}"
    model["title"] = f"Home Bridge · Mobile · {view.title()}"
    model["tags"].append("mobile")
    model["links"] = []
    panels = model["panels"]
    if view == "overview":
        priority = ["Playback", "Front door", "Door hold", "Shared chime cooldown"]
        def rank(panel: dict) -> int:
            """Retain the original order for secondary readouts."""
            return next((i for i, title in enumerate(priority)
                         if panel["title"].startswith(title)), len(priority))
        panels.sort(key=rank)
    nav_id = max(panel["id"] for panel in panels) + 1
    top = NAV_HEIGHT
    for panel in panels:
        height = HEIGHTS[panel["type"]]
        panel["gridPos"] = {"x": 0, "y": top, "w": GRID_WIDTH, "h": height}
        top += height
    model["panels"] = [navigation(view, 0, nav_id), *panels, navigation(view, top, nav_id + 1)]
    return model


def main() -> None:
    """Publish complete JSON files so Grafana never reads a partial write."""
    for view in VIEWS:
        target = DASHBOARDS / f"phone-{view}.json"
        content = json.dumps(mobile_dashboard(view), indent=2, ensure_ascii=False) + "\n"
        if target.exists() and target.read_text() == content:
            continue
        temporary = target.with_suffix(".tmp")
        temporary.write_text(content)
        temporary.chmod(0o644)
        temporary.replace(target)


if __name__ == "__main__":
    main()
