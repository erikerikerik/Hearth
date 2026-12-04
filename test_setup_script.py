"""Hearth.command: the one-window install / run / uninstall entry point (synthetic, runs on Linux)."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).parent
SCRIPT = ROOT / "Hearth.command"
WINDOW = ROOT / "installer" / "gui" / "hearth-window.js"


class SetupScriptTextTests(unittest.TestCase):
    def test_entry_point_is_executable_bash(self):
        self.assertTrue(os.access(SCRIPT, os.X_OK))
        subprocess.run(["/bin/bash", "-n", str(SCRIPT)], check=True)

    def test_window_script_parses(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node is required to syntax-check the window script")
        subprocess.run([node, "--check", str(WINDOW)], check=True)

    def test_window_has_the_three_buttons_and_password_reset(self):
        text = WINDOW.read_text()
        for title in ('"Install"', '"Run"', '"Uninstall"', '"Forgot password?"', '"Stop"'):
            self.assertIn(title, text)
        self.assertIn('SCRIPT, kind, "--gui"', text)

    def test_password_never_on_a_command_line(self):
        text = SCRIPT.read_text()
        self.assertIn("with hidden answer", text)
        self.assertIn("read -r -s", text)
        self.assertIn('printf \'%s\\n\' "$first" | "$PYTHON" "$ROOT/tools/set_password.py"', text)
        self.assertNotIn("set_password.py \"$first\"", text)

    def test_running_stays_loopback_and_offline(self):
        text = SCRIPT.read_text()
        self.assertNotIn("0.0.0.0", text)
        self.assertIn('exec /bin/bash "$ROOT/scripts/launch_testbed.sh"', text)
        launcher = (ROOT / "scripts" / "launch_testbed.sh").read_text()
        self.assertIn('if [ -s "$DATA/auth.json" ]; then', launcher)

    def test_window_avoids_bridge_calls_that_fail_on_the_mac(self):
        # Found on the Mac mini (P011 test): initWithString:attributes: is not callable from JXA there,
        # alignment 2 is right-aligned, and a bridged NSString's .length is not a JS number.
        text = WINDOW.read_text()
        self.assertNotIn("initWithStringAttributes", text)
        self.assertIn("alignCenter: 1,", text)
        self.assertNotIn("stringValue.length", text)

    def test_only_this_folders_hearth_counts_as_running(self):
        text = SCRIPT.read_text()
        self.assertIn('grep -qF "$ROOT/run_dev.py"', text)
        self.assertIn("other_running && die", text)
        self.assertIn('running && die "Hearth is running.', text)

    def test_uninstall_removes_only_hearth_models(self):
        text = SCRIPT.read_text()
        self.assertIn('"models--" + repo.replace("/", "--")', text)
        self.assertNotIn('rm -rf "$hub"', text)


class SetupScriptBehaviourTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.home = self.tmp / "folder"
        (self.home / "config").mkdir(parents=True)
        (self.home / "tools").mkdir()
        shutil.copy(SCRIPT, self.home / "Hearth.command")
        shutil.copy(ROOT / "config" / "models.json", self.home / "config" / "models.json")
        shutil.copy(ROOT / "tools" / "set_password.py", self.home / "tools" / "set_password.py")
        # A stand-in for Hearth's environment: the running interpreter (which has argon2 for the test suite).
        bin_dir = self.home / ".venv-ai" / "bin"
        bin_dir.mkdir(parents=True)
        (bin_dir / "python").write_text('#!/bin/sh\nexec "%s" "$@"\n' % sys.executable)
        (bin_dir / "python").chmod(0o755)
        self.hf = self.tmp / "hf"
        config = json.loads((ROOT / "config" / "models.json").read_text())
        self.ours = self.hf / "hub" / ("models--" + config["tts"]["mlx"].replace("/", "--"))
        self.theirs = self.hf / "hub" / "models--someone--else"
        for folder in (self.ours, self.theirs):
            folder.mkdir(parents=True)
            (folder / "weights").write_text("synthetic")
        self.env = {**os.environ, "HEARTH_SETUP_TEST": "1", "HF_HOME": str(self.hf), "HF_HUB_CACHE": ""}
        self.env.pop("HF_HUB_CACHE")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_step(self, step, stdin):
        return subprocess.run(["/bin/bash", str(self.home / "Hearth.command"), step], input=stdin, text=True,
                              capture_output=True, env=self.env, cwd=self.home, timeout=60)

    def test_password_reset_stores_only_a_verifiable_hash(self):
        result = self.run_step("password", "y\nshort\nsynthetic-pass\nsynthetic-pass\n")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("too short", result.stdout)
        auth = (self.home / "runtime" / "testbed" / "auth.json").read_text()
        self.assertNotIn("synthetic-pass", auth)
        from argon2 import PasswordHasher
        self.assertTrue(PasswordHasher().verify(json.loads(auth)["password_hash"], "synthetic-pass"))
        self.assertEqual((self.home / "runtime" / "testbed" / "auth.json").stat().st_mode & 0o777, 0o600)

    def test_uninstall_needs_the_exact_confirmation(self):
        (self.home / "runtime").mkdir()
        result = self.run_step("uninstall", "yes\n")
        self.assertIn("Nothing was deleted", result.stdout)
        self.assertTrue((self.home / ".venv-ai").exists())
        self.assertTrue(self.ours.exists())

    def test_uninstall_removes_environment_data_and_only_hearth_models(self):
        (self.home / "runtime" / "testbed").mkdir(parents=True)
        result = self.run_step("uninstall", "UNINSTALL\n")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertFalse((self.home / ".venv-ai").exists())
        self.assertFalse((self.home / "runtime").exists())
        self.assertFalse(self.ours.exists())
        self.assertTrue(self.theirs.exists())
        self.assertTrue((self.home / "Hearth.command").exists())


class RunDevPasswordTests(unittest.TestCase):
    """run_dev.py must start with only the hash Hearth.command saved (no env password)."""

    def run_check(self, data_dir, extra_env=None):
        env = {k: v for k, v in os.environ.items() if not k.startswith("HEARTH_")}
        env.update({"HEARTH_DATA_DIR": str(data_dir), **(extra_env or {})})
        code = "import run_dev, uvicorn; uvicorn.run = lambda *a, **k: print('would start'); run_dev.main()"
        return subprocess.run([sys.executable, "-c", code], cwd=ROOT, env=env, text=True,
                              capture_output=True, timeout=60)

    def test_saved_hash_is_enough_to_start(self):
        with tempfile.TemporaryDirectory() as tmp:
            from argon2 import PasswordHasher
            Path(tmp, "auth.json").write_text(json.dumps({"password_hash": PasswordHasher().hash("synthetic-pass")}))
            result = self.run_check(tmp, {"HEARTH_DEV_PASSWORD": ""})
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("would start", result.stdout)

    def test_no_password_refuses_to_start(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = self.run_check(tmp)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("No password set", result.stderr)


if __name__ == "__main__":
    unittest.main()
