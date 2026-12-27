// Hearth's floating orb: a see-through window over the desktop that shows http://127.0.0.1:4173/float/.
// Built on this Mac by scripts/build_orb.sh. It talks only to Hearth on this Mac, stores nothing but where the orb
// sits and whether words are shown, and forgets the sign-in when it quits.
import AppKit
import WebKit

struct Options {
    var url = URL(string: "http://127.0.0.1:4173")!
    var check: String?                       // --check <file>: write what the window can do as JSON, then quit
    init(_ arguments: [String]) {
        var index = 1
        while index + 1 < arguments.count {
            if arguments[index] == "--url", let value = URL(string: arguments[index + 1]), ["127.0.0.1", "localhost"].contains(value.host ?? "") { url = value }
            if arguments[index] == "--check" { check = arguments[index + 1] }
            index += 2
        }
    }
}

// Takes clicks and typing without bringing Hearth in front of the app being used.
final class OrbPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}
final class OrbWebView: WKWebView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

final class OrbApp: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private let options = Options(CommandLine.arguments)
    private let store = WKWebsiteDataStore.nonPersistent()   // shared by both windows, so one sign-in serves both
    private let defaults = UserDefaults.standard
    private var panel: OrbPanel!
    private var orbView: OrbWebView!
    private var workshop: NSWindow?
    private var workshopView: WKWebView?
    private var regions: [NSRect] = []                       // where clicks belong to Hearth, in page coordinates
    private var monitors: [Any] = []

    // ---------- start ----------
    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        let screen = savedScreen()
        panel = OrbPanel(contentRect: screen.visibleFrame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.title = "Hearth"
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.isMovable = false
        panel.animationBehavior = .none
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        panel.ignoresMouseEvents = true

        let configuration = makeConfiguration()
        configuration.userContentController.add(self, name: "hearth")
        orbView = OrbWebView(frame: NSRect(origin: .zero, size: screen.visibleFrame.size), configuration: configuration)
        orbView.autoresizingMask = [.width, .height]
        orbView.setValue(false, forKey: "drawsBackground")
        orbView.underPageBackgroundColor = .clear
        orbView.navigationDelegate = self
        orbView.uiDelegate = self
        panel.contentView = orbView
        panel.setFrame(screen.visibleFrame, display: true)
        panel.orderFrontRegardless()
        loadOrb()

        // Watching only where the pointer is needs no permission. Keys are never watched.
        let pointer: NSEvent.EventTypeMask = [.mouseMoved, .leftMouseDragged, .leftMouseUp]
        if let monitor = NSEvent.addGlobalMonitorForEvents(matching: pointer, handler: { [weak self] _ in self?.routePointer() }) { monitors.append(monitor) }
        if let monitor = NSEvent.addLocalMonitorForEvents(matching: pointer, handler: { [weak self] event in self?.routePointer(); return event }) { monitors.append(monitor) }
        if let monitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown], handler: { [weak self] _ in self?.tellOrb("clickedElsewhere()") }) { monitors.append(monitor) }
        NotificationCenter.default.addObserver(self, selector: #selector(screensChanged), name: NSApplication.didChangeScreenParametersNotification, object: nil)
        if let file = options.check { DispatchQueue.main.asyncAfter(deadline: .now() + 8) { self.runCheck(file) } }
    }

    private func makeConfiguration() -> WKWebViewConfiguration {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = store
        configuration.mediaTypesRequiringUserActionForPlayback = []
        return configuration
    }

    private func loadOrb() {
        var parts = URLComponents(url: options.url.appendingPathComponent("float/"), resolvingAgainstBaseURL: false)!
        var items = [URLQueryItem(name: "words", value: defaults.object(forKey: "words") as? Bool == false ? "0" : "1")]
        if let x = defaults.object(forKey: "orbX") as? Double, let y = defaults.object(forKey: "orbY") as? Double {
            items += [URLQueryItem(name: "x", value: String(x)), URLQueryItem(name: "y", value: String(y))]
        }
        parts.queryItems = items
        orbView.load(URLRequest(url: parts.url!, cachePolicy: .reloadIgnoringLocalCacheData))
    }

    // An app without a menu has no Paste or Close shortcuts, so give it a small one.
    private func buildMenu() {
        let bar = NSMenu()
        func add(_ title: String, _ entries: [(String, Selector, String)]) {
            let holder = NSMenuItem(), menu = NSMenu(title: title)
            for (name, action, key) in entries { menu.addItem(withTitle: name, action: action, keyEquivalent: key) }
            holder.submenu = menu
            bar.addItem(holder)
        }
        add("Hearth", [("Quit Hearth", #selector(NSApplication.terminate(_:)), "q")])
        add("Edit", [("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
        add("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Close", #selector(NSWindow.performClose(_:)), "w")])
        NSApp.mainMenu = bar
    }

    // ---------- pointer and screens ----------
    // The window covers the screen but only takes the pointer where the page has drawn something.
    private func routePointer() {
        guard panel != nil, NSEvent.pressedMouseButtons == 0 else { return }
        let mouse = NSEvent.mouseLocation, frame = panel.frame
        let point = NSPoint(x: mouse.x - frame.minX, y: frame.maxY - mouse.y)
        let inside = regions.contains { $0.contains(point) }
        if panel.ignoresMouseEvents == inside { panel.ignoresMouseEvents = !inside }
    }

    private func savedScreen() -> NSScreen {
        let saved = defaults.integer(forKey: "screen")
        return NSScreen.screens.first { number($0) == saved } ?? NSScreen.main ?? NSScreen.screens[0]
    }
    private func number(_ screen: NSScreen) -> Int {
        (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.intValue ?? 0
    }
    private func followDrag() {
        let mouse = NSEvent.mouseLocation
        guard let screen = NSScreen.screens.first(where: { NSMouseInRect(mouse, $0.frame, false) }), screen.visibleFrame != panel.frame else { return }
        panel.setFrame(screen.visibleFrame, display: true)
        defaults.set(number(screen), forKey: "screen")
    }
    @objc private func screensChanged() { panel.setFrame(savedScreen().visibleFrame, display: true) }

    // ---------- messages from the orb page ----------
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.webView === orbView, message.frameInfo.isMainFrame, isHearth(message.frameInfo.request.url),
              let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "regions":
            regions = (body["rects"] as? [[Double]] ?? []).filter { $0.count == 4 }.map { NSRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) }
            routePointer()
        case "dragging": followDrag()
        case "moved":
            guard let x = body["x"] as? Double, let y = body["y"] as? Double else { return }
            defaults.set(x, forKey: "orbX"); defaults.set(y, forKey: "orbY")
        case "words": defaults.set(body["on"] as? Bool ?? true, forKey: "words")
        case "workshop": openWorkshop()
        case "quit": NSApp.terminate(nil)
        default: break
        }
    }
    private func tellOrb(_ call: String) { orbView.evaluateJavaScript("window.hearthOrb?.\(call)", completionHandler: nil) }

    // ---------- the workshop, in an ordinary window ----------
    private func openWorkshop() {
        if workshop == nil {
            let space = (panel.screen ?? NSScreen.main)?.visibleFrame.size ?? NSSize(width: 1280, height: 800)
            let size = NSSize(width: min(1440, space.width * 0.86), height: min(900, space.height * 0.88))
            let window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
            window.title = "Hearth workshop"
            window.appearance = NSAppearance(named: .darkAqua)
            window.backgroundColor = NSColor(srgbRed: 0.07, green: 0.043, blue: 0.027, alpha: 1)
            window.contentMinSize = NSSize(width: 1000, height: 640)
            window.isReleasedWhenClosed = false
            window.delegate = self
            let view = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: makeConfiguration())
            view.navigationDelegate = self
            view.uiDelegate = self
            window.contentView = view
            window.center()
            workshop = window
            workshopView = view
            var parts = URLComponents(url: options.url, resolvingAgainstBaseURL: false)!
            parts.path = "/"
            parts.queryItems = [URLQueryItem(name: "workshop", value: "1")]
            view.load(URLRequest(url: parts.url!, cachePolicy: .reloadIgnoringLocalCacheData))
            tellOrb("workshop(true)")
        }
        NSApp.setActivationPolicy(.regular)   // a Dock icon while there is an ordinary window to come back to
        NSApp.activate(ignoringOtherApps: true)
        workshop?.makeKeyAndOrderFront(nil)
    }
    func windowWillClose(_ notification: Notification) {
        guard let closing = notification.object as? NSWindow, closing === workshop else { return }
        workshopView?.stopLoading()
        workshop = nil
        workshopView = nil
        NSApp.setActivationPolicy(.accessory)
        panel.orderFrontRegardless()
        tellOrb("workshop(false)")
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool { panel.orderFrontRegardless(); workshop?.makeKeyAndOrderFront(nil); return false }

    // ---------- only Hearth, only on this Mac ----------
    private func isHearth(_ url: URL?) -> Bool { url?.scheme == options.url.scheme && url?.host == options.url.host && url?.port == options.url.port }

    @objc(webView:decidePolicyForNavigationAction:decisionHandler:)
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(isHearth(action.request.url) ? .allow : .cancel)
    }
    // Hearth's own orb page may ask for the microphone; macOS still asks the person. Nothing else may, and never the camera.
    @objc(webView:requestMediaCapturePermissionForOrigin:initiatedByFrame:type:decisionHandler:)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let ours = webView === orbView && frame.isMainFrame && origin.host == options.url.host && origin.port == (options.url.port ?? 0)
        decisionHandler(ours && type == .microphone ? .grant : .deny)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { retry(webView) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { retry(webView) }
    private func retry(_ webView: WKWebView) {
        if webView === orbView { regions = []; routePointer() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self, weak webView] in
            guard let self, let webView else { return }
            if webView === self.orbView { self.loadOrb() } else { webView.reload() }
        }
    }

    // ---------- self-check for the build and for tests ----------
    private func runCheck(_ file: String) {
        let script = """
        return { ready: document.documentElement.dataset.float || "", secure: isSecureContext, microphoneApi: !!navigator.mediaDevices?.getUserMedia,
                 worklet: typeof AudioWorkletNode === "function", renderer: document.documentElement.dataset.orbRenderer || "", mic: document.documentElement.dataset.micState || "",
                 width: innerWidth, height: innerHeight }
        """
        orbView.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            var facts: [String: Any] = ["page": (try? result.get()) as? [String: Any] ?? [:], "regions": self.regions.count, "visible": self.panel.isVisible,
                "seeThrough": !self.panel.isOpaque, "level": self.panel.level.rawValue, "allSpaces": self.panel.collectionBehavior.contains([.canJoinAllSpaces, .fullScreenAuxiliary])]
            if case .failure(let error) = result { facts["error"] = String(describing: error) }
            if let data = try? JSONSerialization.data(withJSONObject: facts, options: [.prettyPrinted, .sortedKeys]) { try? data.write(to: URL(fileURLWithPath: file)) }
            NSApp.terminate(nil)
        }
    }
}

let application = NSApplication.shared
let orbApp = OrbApp()
application.delegate = orbApp
application.setActivationPolicy(.accessory)      // no Dock icon while it is only an orb
application.run()
