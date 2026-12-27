"""The floating desktop orb: its server route, and rules its Mac app and launcher must keep."""
import os
import plistlib
import re
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from argon2 import PasswordHasher
from fastapi.testclient import TestClient

import app.main as main
from app.main import create_app

ROOT = Path(__file__).parent
SWIFT = (ROOT / "installer" / "orb" / "HearthOrb.swift").read_text()
BUILD = ROOT / "scripts" / "build_orb.sh"
PASSWORD = "synthetic-orb-password"


class KeepSignedInTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.client = TestClient(create_app(password_hash=PasswordHasher().hash(PASSWORD), cookie_secure=False, db_path=Path(self.tmp.name) / "h.sqlite3"), base_url="http://127.0.0.1:4173")

    def login(self):
        return {"X-CSRF-Token": self.client.post("/api/auth/login", json={"password": PASSWORD}).json()["csrf_token"]}

    def test_needs_a_session_and_its_token(self):
        self.assertEqual(self.client.post("/api/session/keep").status_code, 401)
        self.login()
        self.assertEqual(self.client.post("/api/session/keep").status_code, 403)

    def test_renews_the_browser_cookie_safely(self):
        response = self.client.post("/api/session/keep", headers=self.login())
        self.assertEqual(response.status_code, 200)
        cookie = response.headers["set-cookie"].lower()
        self.assertIn(f"max-age={main.SESSION_TTL_SECONDS}", cookie)
        self.assertIn("httponly", cookie)
        self.assertIn("samesite=strict", cookie)

    def test_a_long_talk_stays_signed_in_only_while_renewed(self):
        real = main.time.time
        headers = self.login()
        for minutes in (20, 40, 60):
            with patch.object(main.time, "time", lambda m=minutes: real() + m * 60):
                self.assertEqual(self.client.post("/api/session/keep", headers=headers).status_code, 200)
        with patch.object(main.time, "time", lambda: real() + 60 * 60 + main.SESSION_TTL_SECONDS + 60):
            self.assertEqual(self.client.post("/api/session/keep", headers=headers).status_code, 401)

    def test_renewing_does_not_keep_the_shelf_open(self):
        headers = self.login()
        self.client.post("/api/shelf/lock", headers=headers)
        self.client.post("/api/session/keep", headers=headers)
        self.assertFalse(self.client.get("/api/session").json()["shelf_unlocked"])

    def test_orb_page_is_served_with_the_strict_policy(self):
        response = self.client.get("/float/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("/float/float.js", response.text)
        self.assertNotRegex(response.text, r"<script(?![^>]*src=)")


class MacAppTests(unittest.TestCase):
    def test_talks_only_to_hearth_on_this_mac(self):
        self.assertEqual(set(re.findall(r"https?://[^\s\"/]+", SWIFT)), {"http://127.0.0.1:4173"})
        for word in ("URLSession", "NWConnection", ".keyDown", "CGEventTap", "ScreenCapture", "AXUIElement"):
            self.assertNotIn(word, SWIFT)
        self.assertIn("nonPersistent()", SWIFT)

    def test_grants_only_the_microphone_and_only_to_the_orb(self):
        self.assertIn("ours && type == .microphone ? .grant : .deny", SWIFT)
        plist = plistlib.loads((ROOT / "installer" / "orb" / "Info.plist").read_bytes())
        self.assertTrue(plist["LSUIElement"])
        self.assertIn("stays on this Mac", plist["NSMicrophoneUsageDescription"])
        self.assertFalse([key for key in plist if "Camera" in key or "Location" in key])

    def test_build_script_downloads_nothing(self):
        text = BUILD.read_text()
        self.assertTrue(os.access(BUILD, os.X_OK))
        subprocess.run(["/bin/bash", "-n", str(BUILD)], check=True)
        for word in ("curl", "brew", "sudo", "--install >"):
            self.assertNotIn(word, text)

    def test_launcher_stops_hearth_when_the_orb_quits(self):
        text = (ROOT / "scripts" / "launch_testbed.sh").read_text()
        self.assertIn("HEARTH_FRONT", text)
        self.assertIn('kill -0 "$ORB_PID"', text)

    def test_setup_window_has_the_orb_button(self):
        window = (ROOT / "installer" / "gui" / "hearth-window.js").read_text()
        self.assertIn('bigButton("Float on my desktop"', window)
        self.assertIn("orb|float) do_orb", (ROOT / "Hearth.command").read_text())


if __name__ == "__main__":
    unittest.main()
