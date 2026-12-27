import test from "node:test";
import assert from "node:assert/strict";
import { ORB, clampOrb, placePanel, captionTail, micText, micLook } from "../dist/float/float-core.js";

const screen = { w: 1280, h: 720 }, menu = { w: 348, h: 520 }, words = { w: 404, h: 120 };

test("the orb always stays wholly on the screen", () => {
  assert.deepEqual(clampOrb({ x: -50, y: 9999 }, screen), { x: 10, y: 720 - ORB - 10 });
  assert.deepEqual(clampOrb({ x: 300, y: 200 }, screen), { x: 300, y: 200 });
});

test("the menu and the words never leave the screen or cover the orb, wherever the orb is", () => {
  for (const area of [screen, { w: 1440, h: 860 }, { w: 2560, h: 1400 }]) for (let x = 0; x < area.w; x += 90) for (let y = 0; y < area.h; y += 70) {
    const orb = clampOrb({ x, y }, area);
    for (const [kind, size] of [["menu", menu], ["words", words]]) {
      const at = placePanel(kind, orb, size, area), where = `${kind} for orb ${orb.x},${orb.y} on ${area.w}x${area.h}`;
      assert.ok(at.x >= 0 && at.y >= 0 && at.x + size.w <= area.w && at.y + size.h <= area.h, `${where} is off screen`);
      const apart = at.x >= orb.x + ORB || at.x + size.w <= orb.x || at.y >= orb.y + ORB || at.y + size.h <= orb.y;
      assert.ok(apart, `${where} covers the orb`);
    }
  }
});

test("a long reply shows its latest whole sentences", () => {
  assert.equal(captionTail("  Short   one. "), "Short one.");
  const long = "First sentence is here. ".repeat(10) + "What stayed with you?";
  const tail = captionTail(long, 60);
  assert.ok(tail.length <= 60 && tail.endsWith("What stayed with you?") && tail.startsWith("First sentence"));
  const run = captionTail("word ".repeat(100), 50);
  assert.ok(run.startsWith("… word") && run.length <= 52);
  assert.equal(captionTail(null), "");
});

test("the microphone is only called on when it is really live", () => {
  for (const state of ["listening", "waiting"]) { assert.equal(micLook(state), "on"); assert.match(micText(state), /^On\./); }
  for (const state of ["paused", "blocked", "unavailable", "needsLogin", "reconnecting", undefined]) { assert.equal(micLook(state), "off"); assert.doesNotMatch(micText(state), /^On/); }
  assert.match(micText("listening", true), /^Off/);
});
