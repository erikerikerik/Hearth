// The 3D workshop on its own, in a browser: it must follow the real controls, rest behind the curtain and give way to the flat workshop.
// Runs with software drawing, so it checks behaviour and never speed. Environment variables are the same as browser_acceptance.mjs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { chromium } = createRequire(import.meta.url)(process.env.HEARTH_PLAYWRIGHT || "/Applications/ChatGPT.app/Contents/Resources/cua_node/lib/node_modules/playwright");
const root = new URL("..", import.meta.url).pathname, origin = "http://127.0.0.1:4175", password = "synthetic-room-check", dataDir = mkdtempSync(join(tmpdir(), "hearth-room-"));
const executablePath = process.env.HEARTH_BROWSER === "default" ? undefined : (process.env.HEARTH_BROWSER || "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser");
const server = spawn(process.env.HEARTH_TEST_PYTHON || `${root}.venv/bin/python`, ["run_dev.py"], {
  cwd: root, stdio: "ignore",
  env: { ...process.env, HEARTH_DEV_PASSWORD: password, HEARTH_COOKIE_SECURE: "0", HEARTH_DEV_TOOLS: "1", HEARTH_PORT: "4175", HEARTH_DATA_DIR: dataDir, HEARTH_VOICE_ENABLED: "0", HEARTH_LLM_ENABLED: "0" },
});
let browser;
try {
  for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`${origin}/healthz`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  browser = await chromium.launch({ executablePath, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 }, reducedMotion: "reduce" }), errors = [], foreign = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (!r.url().startsWith(origin) && !r.url().startsWith("data:")) foreign.push(r.url()); });
  const mode = () => page.evaluate(() => document.documentElement.dataset.workshop);
  const ready = () => page.waitForFunction(() => document.documentElement.dataset.workshop, null, { timeout: 60_000 });
  const frames = () => page.evaluate(() => window.hearthRoom.stats().frames);

  await page.goto(`${origin}/?room=flat`); await ready();
  assert.equal(await mode(), "flat");
  assert.equal(await page.locator("#room, .room3d").count(), 0);

  await page.goto(`${origin}/?room=3d`); await ready();
  assert.equal(await mode(), "room3d");
  assert.equal(await page.locator("#room").getAttribute("aria-hidden"), "true");
  await page.waitForTimeout(500);
  const resting = await frames();
  await page.waitForTimeout(700);
  assert.equal(await frames(), resting, "nothing is drawn while the curtain is down");

  await page.evaluate(() => { const d = window.__hearth.detents(); window.__hearth.glide(d.at(-1)); });
  await page.locator("#unlock").click();
  await page.locator("#shelfPassword").fill(password);
  await page.locator("#shelfLogin").press("Enter");
  await page.waitForFunction(() => document.querySelector("#gate").hidden);
  await page.evaluate(() => window.hearthRoom.settle());
  const furnished = await page.evaluate(() => window.hearthRoom.stats().objects);
  assert.ok(furnished > 30, `only ${furnished} objects stand in the room`);
  assert.ok(await frames() > resting);

  // The page is still what people operate: focus, keys and clicks land on the same controls.
  const warmth = page.locator('.vial[data-k="warmth"]'), before = Number(await warmth.getAttribute("aria-valuenow"));
  await warmth.focus(); await page.keyboard.press("ArrowUp");
  assert.equal(Number(await warmth.getAttribute("aria-valuenow")), Math.min(100, before + 5));
  await page.locator('.bjar[data-cat="habits"]').click();
  assert.equal(await page.locator("#memlist .mrow").count(), 2);
  assert.deepEqual(foreign, []);
  assert.deepEqual(errors, []);

  await page.evaluate(() => document.querySelector("#room").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await page.waitForFunction(() => document.documentElement.dataset.workshop === "flat");
  assert.equal(await page.locator("#room, .room3d").count(), 0);
  assert.equal(await page.locator("#memlist .mrow").count(), 2);
  process.stdout.write("3D workshop checked: follows the controls, rests behind the curtain, falls back to flat.\n");
} finally {
  await browser?.close();
  server.kill("SIGTERM");
  rmSync(dataDir, { recursive: true, force: true });
}
