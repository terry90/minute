import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        NativeBridge.removePreviousExports()
        return true
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var calls: CallMonitor?
    private let cover = UIView()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        let controller = MinuteViewController()
        window.rootViewController = controller
        self.window = window
        window.makeKeyAndVisible()
        calls = CallMonitor()
        cover.backgroundColor = controller.view.backgroundColor
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        calls?.becameActive()
        MinuteStore.shared.sync()
        MinuteStore.shared.signal?()
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        calls?.enteredBackground()
        guard let window else { return }
        cover.frame = window.bounds
        window.addSubview(cover)
    }

    func sceneWillEnterForeground(_ scene: UIScene) {
        cover.removeFromSuperview()
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        calls = nil
        window = nil
    }
}

private final class MinuteViewController: UIViewController, WKNavigationDelegate {
    private let document = Bundle.main.url(forResource: "index", withExtension: "html")
    private var page: WKWebView?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 247 / 255, green: 248 / 255, blue: 244 / 255, alpha: 1)
        guard let document else {
            reportFailure()
            return
        }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(
            NativeBridge(presenter: self, document: document), contentWorld: .page, name: "minute"
        )
        let web = WKWebView(frame: view.bounds, configuration: config)
        web.navigationDelegate = self
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.isOpaque = false
        web.backgroundColor = view.backgroundColor
        view.addSubview(web)
        page = web
        MinuteStore.shared.signal = { [weak web] in
            web?.evaluateJavaScript("window.dispatchEvent(new Event('minute-events'))")
        }
        loadPage()
    }

    private func loadPage() {
        guard let document else { return }
        page?.loadFileURL(document, allowingReadAccessTo: document)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let document, navigationAction.targetFrame?.isMainFrame == true,
              navigationAction.request.url?.standardizedFileURL == document.standardizedFileURL else {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loadPage()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        reportFailure()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        reportFailure()
    }

    private func reportFailure() {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.presentedViewController == nil else { return }
            let alert = UIAlertController(title: "Minute", message: "Impossible de charger l’application.", preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Réessayer", style: .default) { [weak self] _ in self?.loadPage() })
            self.present(alert, animated: true)
        }
    }
}
