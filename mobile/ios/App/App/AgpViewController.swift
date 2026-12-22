import UIKit
import WebKit
import AVFoundation
import Network
import Capacitor

/// قواعد التنقل داخل التطبيق. نفس القواعد بأندرويد: AgpRules.java. أي تعديل هنا ينعمل هناك.
enum AgpRules {
    static let home = URL(string: "https://aymngames.online/app.html")!
    private static let siteHosts = ["aymngames.online", "www.aymngames.online"]
    // صفحات الموقع اللي تستبدلها شاشة التطبيق (الألعاب كلها ترجع لـgames.html عند الخروج)
    private static let homePaths = ["", "/", "/index.html", "/games.html"]
    // الشراء مخفي بالتطبيق (سياسة المتاجر) ويبقى بالموقع
    private static let blockedPaths = ["/store.html", "/pricing.html", "/frames.html", "/redeem.html"]
    private static let blockedHosts = ["aymn.store", "salla.sa", "creators.sa", "moyasar.com", "paylink.sa"]

    static func isSite(_ url: URL) -> Bool { siteHosts.contains(url.host ?? "") }
    static func isHome(_ url: URL?) -> Bool { url.map { isSite($0) && $0.path == "/app.html" } ?? false }
    static func isGame(_ url: URL?) -> Bool {
        guard let url = url, isSite(url) else { return false }
        return url.path.hasPrefix("/games/") || url.path.hasPrefix("/discord-games/")
    }
    static func isBlocked(_ url: URL) -> Bool {
        let host = url.host ?? ""
        if blockedHosts.contains(where: { host == $0 || host.hasSuffix("." + $0) }) { return true }
        return isSite(url) && blockedPaths.contains(url.path)
    }
    /// رابط شاشة التطبيق البديلة، مع نفس الـquery (مثل ?locked=login من حارس الألعاب). nil = ما يتحوّل.
    static func homeRedirect(_ url: URL) -> URL? {
        guard isSite(url), homePaths.contains(url.path) else { return nil }
        var parts = URLComponents(url: home, resolvingAgainstBaseURL: false)!
        parts.percentEncodedQuery = URLComponents(url: url, resolvingAgainstBaseURL: false)?.percentEncodedQuery
        return parts.url
    }
}

/// يقرر لكل رابط: يكمل، يتحوّل لشاشة التطبيق، أو ينمنع.
@objc(AgpShellPlugin)
class AgpShellPlugin: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "AgpShellPlugin"
    let jsName = "AgpShell"
    let pluginMethods: [CAPPluginMethod] = []

    private let monitor = NWPathMonitor()
    private var lastURL: URL?
    private var retriedURL: URL?

    override func load() { monitor.start(queue: .global(qos: .utility)) }
    deinit { monitor.cancel() }

    override func shouldOverrideLoad(_ action: WKNavigationAction) -> NSNumber? {
        guard let url = action.request.url else { return nil }
        let newWindow = action.targetFrame == nil
        guard newWindow || action.targetFrame?.isMainFrame == true else { return nil }

        if url.lastPathComponent == "offline.html" { return handleOffline() }
        if AgpRules.isBlocked(url) {
            (bridge?.viewController as? AgpViewController)?.showBlocked()
            return true
        }
        if let target = AgpRules.homeRedirect(url) { open(target); return true }
        // target="_blank" لصفحة بالموقع: تفتح داخل التطبيق بدل سفاري
        if newWindow && AgpRules.isSite(url) { open(url); return true }

        lastURL = url
        return nil
    }

    /// Capacitor يفتح صفحة «ما فيه اتصال» لأي تحميل يفشل، حتى لو انلغى بسبب انتقال ثاني.
    /// لو الشبكة شغالة نعيد نفس الرابط مرة وحدة، ولو فشل مرة ثانية تطلع الصفحة.
    private func handleOffline() -> NSNumber? {
        guard monitor.currentPath.status == .satisfied, let url = lastURL, retriedURL != url else {
            retriedURL = nil
            return nil
        }
        retriedURL = url
        open(url)
        return true
    }

    private func open(_ url: URL) {
        DispatchQueue.main.async { [weak self] in _ = self?.webView?.load(URLRequest(url: url)) }
    }
}

class AgpViewController: CAPBridgeViewController {
    private var urlObserver: NSKeyValueObservation?
    private let backButton = UIButton(type: .system)
    private var fadeWork: DispatchWorkItem?
    private var inGame = false

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(AgpShellPlugin())
        statusBarStyle = .lightContent

        // الصوت يشتغل حتى لو الجهاز على الصامت، وما يقطع صوت تطبيق البث
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])

        guard let webView = webView else { return }
        webView.allowsBackForwardNavigationGestures = false
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = UIDevice.current.userInterfaceIdiom == .pad ? .never : .automatic
        setUpBackButton(on: webView)
        urlObserver = webView.observe(\.url, options: [.initial, .new]) { [weak self] view, _ in
            DispatchQueue.main.async { self?.pageChanged(view.url) }
        }
    }

    private func pageChanged(_ url: URL?) {
        inGame = AgpRules.isGame(url)
        UIApplication.shared.isIdleTimerDisabled = inGame
        setStatusBarVisible(AgpRules.isHome(url))
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
        let http = url?.scheme == "https"
        backButton.isHidden = !http || AgpRules.isHome(url)
        wakeBackButton()
    }

    override var prefersHomeIndicatorAutoHidden: Bool { inGame }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { inGame ? .all : [] }

    // MARK: زر الرجوع للتطبيق (يخفت بعد 4 ثواني، وينسحب فوق وتحت لو غطى شي باللعبة)

    private func setUpBackButton(on host: UIView) {
        backButton.setImage(UIImage(systemName: "square.grid.2x2.fill"), for: .normal)
        backButton.tintColor = .white
        backButton.backgroundColor = UIColor(red: 0.13, green: 0.10, blue: 0.22, alpha: 0.92)
        backButton.layer.cornerRadius = 14
        backButton.layer.maskedCorners = [.layerMaxXMinYCorner, .layerMaxXMaxYCorner]
        backButton.accessibilityLabel = "رجوع لقائمة الألعاب"
        backButton.isHidden = true
        backButton.frame = CGRect(x: 0, y: host.bounds.midY - 24, width: 44, height: 48)
        backButton.autoresizingMask = [.flexibleTopMargin, .flexibleBottomMargin, .flexibleRightMargin]
        backButton.addTarget(self, action: #selector(backTapped), for: .touchUpInside)
        backButton.addGestureRecognizer(UIPanGestureRecognizer(target: self, action: #selector(backDragged(_:))))
        host.addSubview(backButton)
    }

    private func wakeBackButton() {
        fadeWork?.cancel()
        backButton.alpha = 1
        let work = DispatchWorkItem { [weak self] in
            UIView.animate(withDuration: 0.4, delay: 0, options: .allowUserInteraction) { self?.backButton.alpha = 0.25 }
        }
        fadeWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 4, execute: work)
    }

    @objc private func backDragged(_ pan: UIPanGestureRecognizer) {
        let half = backButton.bounds.height / 2
        let y = backButton.center.y + pan.translation(in: view).y
        backButton.center.y = min(max(y, half + 40), view.bounds.height - half - 40)
        pan.setTranslation(.zero, in: view)
        wakeBackButton()
    }

    @objc private func backTapped() {
        wakeBackButton()
        guard inGame else { return goHome() }
        let alert = UIAlertController(title: "تطلع من اللعبة؟", message: "لو فيه مباراة شغالة بتنتهي.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "كمّل اللعب", style: .cancel))
        alert.addAction(UIAlertAction(title: "اطلع", style: .destructive) { [weak self] _ in self?.goHome() })
        present(alert, animated: true)
    }

    private func goHome() { _ = webView?.load(URLRequest(url: AgpRules.home)) }

    func showBlocked() {
        guard presentedViewController == nil else { return }
        let alert = UIAlertController(title: nil, message: "هذي الصفحة مو متوفرة بالتطبيق.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "تمام", style: .default))
        present(alert, animated: true)
    }
}
