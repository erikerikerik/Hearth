// Hearth's setup window: big green buttons (Install, Run, Float on my desktop, Uninstall) and a "Forgot password?" link.
// Run by Hearth.command with:  osascript -l JavaScript installer/gui/hearth-window.js <hearth folder>
// Plain AppKit through JavaScript for Automation, so nothing needs compiling, signing or installing.
// Every real step is done by Hearth.command <step> --gui. This window only starts it and shows progress.
ObjC.import("Cocoa");

function run(argv) {
  const ROOT = argv[0];
  const SCRIPT = ROOT + "/Hearth.command";
  const LOG_DIR = ObjC.unwrap($.NSHomeDirectory()) + "/Library/Logs/Hearth Setup"; // outside runtime/, which Uninstall deletes
  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy(0); // regular app: Dock icon and a front window
  // AppKit numbers, spelled out so the window does not depend on which constants the bridge exposes.
  const K = { titled: 1, closable: 2, miniaturizable: 4, buffered: 2, boxCustom: 4, alignCenter: 1, wrap: 0,
    font: "NSFont", colour: "NSColor", underline: "NSUnderline" };

  // ---------- colours and type ----------
  const rgb = (r, g, b, a) => $.NSColor.colorWithSRGBRedGreenBlueAlpha(r / 255, g / 255, b / 255, a === undefined ? 1 : a);
  const C = {
    bg: rgb(26, 17, 10), card: rgb(42, 28, 16), ink: rgb(243, 230, 204), dim: rgb(205, 187, 152),
    green: rgb(46, 160, 92), greenHi: rgb(56, 182, 106), red: rgb(176, 74, 48), grey: rgb(92, 80, 66), amber: rgb(240, 169, 74),
  };
  const serif = (size, bold) => {
    const f = $.NSFont.fontWithNameSize(bold ? "Charter-Bold" : "Charter-Roman", size);
    return f.isNil() ? $.NSFont.systemFontOfSizeWeight(size, bold ? 0.4 : 0) : f;
  };

  // Styled text. The JXA bridge on current macOS can't call -[NSAttributedString initWithString:attributes:]
  // (tested on the Mac mini), so build a mutable string and add each attribute.
  function styled(text, pairs) {
    const m = $.NSMutableAttributedString.alloc.initWithString(text);
    const range = $.NSMakeRange(0, text.length); // JS length counts UTF-16 units, like NSString
    pairs.forEach((p) => m.addAttributeValueRange(p[0], p[1], range));
    return m;
  }

  // ---------- state ----------
  let task = null, taskKind = "", logPath = "", busy = false, hearthUp = false;

  function sh(args) { // run a quick command and return its output (used for status only)
    const t = $.NSTask.alloc.init;
    const pipe = $.NSPipe.pipe;
    t.launchPath = "/bin/bash";
    t.arguments = $(args);
    t.standardOutput = pipe;
    t.standardError = $.NSFileHandle.fileHandleWithNullDevice;
    t.launch;
    const data = pipe.fileHandleForReading.readDataToEndOfFile;
    t.waitUntilExit;
    return ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding)) || "";
  }
  function status() {
    const out = sh([SCRIPT, "status"]);
    return {
      installed: /Installed: yes/.test(out), password: /Password: set/.test(out),
      running: /Running: yes/.test(out), brave: /Brave: installed/.test(out),
    };
  }

  // ---------- window ----------
  const W = 520, H = 542;
  const win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(
    $.NSMakeRect(0, 0, W, H), K.titled | K.closable | K.miniaturizable, K.buffered, false);
  win.title = "Hearth";
  win.backgroundColor = C.bg;
  win.titlebarAppearsTransparent = true;
  win.appearance = $.NSAppearance.appearanceNamed("NSAppearanceNameDarkAqua");
  win.releasedWhenClosed = false;
  win.center;
  const view = win.contentView;

  function label(text, x, y, w, h, font, color, align) {
    const f = $.NSTextField.alloc.initWithFrame($.NSMakeRect(x, y, w, h));
    f.stringValue = text; f.font = font; f.textColor = color;
    f.bezeled = false; f.drawsBackground = false; f.editable = false; f.selectable = false;
    f.alignment = align === undefined ? K.alignCenter : align;
    f.cell.wraps = true; f.cell.lineBreakMode = K.wrap;
    view.addSubview(f);
    return f;
  }

  // ---------- target/action handler ----------
  ObjC.registerSubclass({
    name: "HearthHandler",
    methods: {
      "install:": { types: ["void", ["id"]], implementation: function () { start("install"); } },
      "runStop:": { types: ["void", ["id"]], implementation: function () { if (taskKind === "run" && task && task.isRunning) stopHearth(); else start("run"); } },
      "orb:": { types: ["void", ["id"]], implementation: function () { if (taskKind === "orb" && task && task.isRunning) stopHearth(); else start("orb"); } },
      "uninstall:": { types: ["void", ["id"]], implementation: function () { start("uninstall"); } },
      "password:": { types: ["void", ["id"]], implementation: function () { start("password"); } },
      "details:": { types: ["void", ["id"]], implementation: function () { if (logPath) $.NSWorkspace.sharedWorkspace.openFile(logPath); } },
      "tick:": { types: ["void", ["id"]], implementation: function () { tick(); } },
      "windowWillClose:": { types: ["void", ["id"]], implementation: function () { if (task && task.isRunning) task.terminate; app.terminate(null); } },
    },
  });
  const handler = $.HearthHandler.alloc.init;
  win.delegate = handler;

  // Big rounded green button: a filled NSBox with a borderless button on top.
  function bigButton(title, y, action) {
    const box = $.NSBox.alloc.initWithFrame($.NSMakeRect(60, y, W - 120, 58));
    box.boxType = K.boxCustom; box.borderWidth = 0; box.cornerRadius = 14; box.fillColor = C.green;
    view.addSubview(box);
    const b = $.NSButton.alloc.initWithFrame($.NSMakeRect(60, y, W - 120, 58));
    b.bordered = false; b.target = handler; b.action = action;
    view.addSubview(b);
    const set = (text, colour, enabled) => {
      b.attributedTitle = styled(text, [[K.font, serif(22, true)], [K.colour, enabled ? $.NSColor.whiteColor : rgb(255, 255, 255, 0.55)]]);
      box.fillColor = enabled ? colour : C.grey;
      b.enabled = enabled;
    };
    set(title, C.green, true);
    return { set: set };
  }
  function linkButton(title, x, y, w, action) {
    const b = $.NSButton.alloc.initWithFrame($.NSMakeRect(x, y, w, 22));
    b.bordered = false; b.target = handler; b.action = action;
    b.attributedTitle = styled(title, [[K.font, serif(14, false)], [K.colour, C.dim], [K.underline, $.NSNumber.numberWithInt(1)]]);
    view.addSubview(b);
    return b;
  }

  label("Hearth", 0, H - 78, W, 44, serif(34, true), C.ink);
  const subtitle = label("A companion that lives only on this Mac.", 30, H - 104, W - 60, 22, serif(15, false), C.dim);
  const bInstall = bigButton("Install", 350, "install:");
  const bRun = bigButton("Run", 278, "runStop:");
  const bOrb = bigButton("Float on my desktop", 206, "orb:");
  const bUninstall = bigButton("Uninstall", 134, "uninstall:");
  const headline = label("", 30, 76, W - 60, 44, serif(16, true), C.ink);
  const detail = label("", 30, 46, W - 60, 32, $.NSFont.monospacedSystemFontOfSizeWeight(11, 0), C.dim);
  const forgot = linkButton("Forgot password?", 40, 14, 160, "password:");
  const details = linkButton("Show details", W - 200, 14, 160, "details:");
  details.hidden = true;

  // ---------- running a step ----------
  function start(kind) {
    if (busy) return;
    $.NSFileManager.defaultManager.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(LOG_DIR, true, $(), null);
    logPath = LOG_DIR + "/" + kind + ".log";
    $.NSFileManager.defaultManager.createFileAtPathContentsAttributes(logPath, $.NSData.data, $());
    const out = $.NSFileHandle.fileHandleForWritingAtPath(logPath);
    task = $.NSTask.alloc.init;
    task.launchPath = "/bin/bash";
    task.arguments = $([SCRIPT, kind, "--gui"]);
    task.standardOutput = out; task.standardError = out;
    task.standardInput = $.NSFileHandle.fileHandleWithNullDevice;
    taskKind = kind; busy = true; details.hidden = false;
    headline.stringValue = { install: "Installing…", run: "Starting Hearth…", orb: "Starting Hearth…", uninstall: "Uninstall", password: "New password" }[kind];
    detail.stringValue = "";
    task.launch;
    refresh();
  }
  function stopHearth() {
    headline.stringValue = "Stopping Hearth…";
    task.terminate;
  }
  function lastLines() {
    const s = ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(logPath, $.NSUTF8StringEncoding, null)) || "";
    const lines = s.split("\n").map((l) => l.split("\r").pop().trim()).filter(Boolean);
    const steps = lines.filter((l) => l.startsWith("STEP: ") || l.startsWith("STOPPED: "));
    return { step: steps.length ? steps[steps.length - 1] : "", last: lines.length ? lines[lines.length - 1] : "", all: s };
  }
  function tick() {
    if (!task) return;
    const l = lastLines();
    if (l.step) headline.stringValue = l.step.replace(/^STEP: /, "").replace(/^STOPPED: /, "");
    if (l.last && !l.last.startsWith("STEP: ")) detail.stringValue = l.last.slice(0, 140);
    if (taskKind === "run" && task.isRunning && (/is ready|already running/.test(l.all))) {
      hearthUp = true;
      headline.stringValue = "Hearth is running in Brave.";
      detail.stringValue = "Keep this window open while you use Hearth. Press Stop when you are done.";
    }
    if (taskKind === "orb" && task.isRunning && /is ready|already running/.test(l.all)) {
      headline.stringValue = "Hearth is floating on your desktop.";
      detail.stringValue = "Click the orb for its menu. Keep this window open; you can minimize it.";
    }
    if (!task.isRunning) {
      const ok = task.terminationStatus === 0, kind = taskKind;
      task = null; taskKind = ""; busy = false; hearthUp = false;
      if (kind === "run" && ok && /already running/.test(l.all)) { headline.stringValue = "Hearth is already open in Brave."; detail.stringValue = ""; }
      else if (kind === "run" || (kind === "orb" && /Starting Hearth/.test(l.all))) { headline.stringValue = ok ? "Hearth has stopped." : (l.step ? l.step.replace(/^\w+: /, "") : "Hearth could not start."); detail.stringValue = ok ? "" : "Press “Show details” to see why."; }
      else if (!ok) { detail.stringValue = "Something went wrong. Press “Show details” to see why."; }
      else if (kind === "install") { detail.stringValue = ""; }
      refresh();
    }
  }
  function refresh() {
    const s = busy ? null : status();
    const runningHere = taskKind === "run", floating = taskKind === "orb";
    if (busy) {
      bInstall.set("Install", C.green, false);
      bRun.set(runningHere ? "Stop" : "Run", runningHere ? C.red : C.green, runningHere);
      bOrb.set(floating ? "Stop" : "Float on my desktop", floating ? C.red : C.green, floating);
      bUninstall.set("Uninstall", C.green, false);
      forgot.enabled = false;
      return;
    }
    forgot.enabled = true;
    bInstall.set(s.installed ? "Update" : "Install", C.green, !s.running);
    bRun.set("Run", C.green, s.installed || s.running);
    bOrb.set("Float on my desktop", C.green, s.installed && !s.running);
    bUninstall.set("Uninstall", C.green, !s.running);
    forgot.hidden = !s.installed;
    if (!ObjC.unwrap(headline.stringValue)) { // unwrap: the bridged NSString's length is not a JS number
      headline.stringValue = s.running ? "Hearth is already running." : s.installed ? "Hearth is ready. Press Run." : "Press Install to set Hearth up.";
    }
  }

  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(0.7, handler, "tick:", null, true);
  refresh();
  win.makeKeyAndOrderFront(null);
  app.activateIgnoringOtherApps(true);
  app.run;
}
