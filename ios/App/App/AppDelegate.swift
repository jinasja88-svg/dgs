import UIKit
import Capacitor
import WebKit

/// 결제 흐름을 위한 웹뷰 이동 정책.
///
/// 1) https 결제 호스트(capacitor.config 의 plugins.AppLink.paymentHosts)는 웹뷰 안에서 연다.
///    목록에 없는 외부 사이트는 Capacitor 기본 동작대로 Safari 에서 열린다.
/// 2) 카드사·간편결제 앱 스킴(kakaotalk://, ispmobile:// 등)은 해당 앱으로 넘긴다. 단, 지금 웹뷰에
///    떠 있는 페이지가 우리 사이트나 결제 호스트일 때만 허용한다.
class AppLinkPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AppLinkPlugin"
    let jsName = "AppLink"
    let pluginMethods: [CAPPluginMethod] = []

    private let webSchemes: Set<String> = ["http", "https", "about", "blob", "data", "javascript", "file", "capacitor"]
    private var paymentHosts: [String] = []

    override func load() {
        paymentHosts = (getConfig().getArray("paymentHosts") ?? []).compactMap { ($0 as? String)?.lowercased() }
    }

    private func isPaymentHost(_ host: String?) -> Bool {
        guard let host = host?.lowercased() else { return false }
        return paymentHosts.contains { host == $0 || host.hasSuffix("." + $0) }
    }

    private func isAppHost(_ host: String?) -> Bool {
        guard let host = host?.lowercased(), let appHost = bridge?.config.serverURL.host?.lowercased() else { return false }
        return host == appHost
    }

    override func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url, let scheme = url.scheme?.lowercased() else { return nil }

        if scheme == "https", !isAppHost(url.host), isPaymentHost(url.host) {
            return false // 웹뷰 안에서 연다
        }
        if webSchemes.contains(scheme) {
            return nil // Capacitor 기본 정책에 맡김 (우리 사이트는 웹뷰, 그 밖은 Safari)
        }

        // 앱 스킴 실행은 우리 사이트·결제 화면에서 시작된 경우에만 허용한다
        let current = bridge?.webView?.url
        let trusted = isAppHost(current?.host) || (current?.scheme?.lowercased() == "https" && isPaymentHost(current?.host))
        if trusted {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        return true
    }
}

class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(AppLinkPlugin())
    }
}

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    // 푸시 알림: APNs 기기 토큰을 Capacitor PushNotifications 플러그인으로 전달
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}
