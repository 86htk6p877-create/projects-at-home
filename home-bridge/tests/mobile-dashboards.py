"""Check phone navigation and desktop query parity offline with repository JSON."""

import json
import runpy
import unittest
from pathlib import Path

generator = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/mobile-dashboards.py"))


class PhoneLayout(unittest.TestCase):
    def test_both_rows_of_links_own_the_entire_touch_target(self):
        """Keep spacing outside each link and vertical padding inside it."""
        for view in generator["VIEWS"]:
            panels = generator["mobile_dashboard"](view)["panels"]
            header, footer = panels[0], panels[-1]
            self.assertEqual(header["options"], footer["options"])
            self.assertEqual(header["gridPos"]["h"], footer["gridPos"]["h"])
            html = header["options"]["content"]
            self.assertIn("gap:8px", html)
            links = html.split("<a ")[1:]
            self.assertEqual(len(links), 3)
            for link in links:
                style = link.split(">")[0]
                self.assertIn("min-height:64px", style)
                self.assertIn("padding:20px 0", style)

    def test_navigation_and_panel_parity(self):
        """Check both navigation bars, contiguous positions and all source queries."""
        for view in generator["VIEWS"]:
            with self.subTest(view=view):
                mobile = generator["mobile_dashboard"](view)
                original = json.loads((generator["DASHBOARDS"] / f"{view}.json").read_text())
                panels = mobile["panels"]
                self.assertEqual(len(set(p["id"] for p in panels)), len(panels))
                self.assertEqual({p["id"]: p["targets"] for p in panels[1:-1]},
                                 {p["id"]: p["targets"] for p in original["panels"]})
                for bar in (panels[0], panels[-1]):
                    for name in generator["VIEWS"]:
                        self.assertIn(f'/d/bridge-phone-{name}/mobile?kiosk', bar["options"]["content"])
                top = 0
                for p in panels:
                    self.assertEqual(p["gridPos"]["y"], top)
                    self.assertEqual(p["gridPos"]["w"], 24)
                    top += p["gridPos"]["h"]


if __name__ == "__main__":
    unittest.main()
