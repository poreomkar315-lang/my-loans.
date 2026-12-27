// The iPhone's own tab bar (real Liquid Glass on iOS 26) on top of the web screens.
import UIKit
import WebKit
import Capacitor

class MainViewController: CAPBridgeViewController, UITabBarDelegate, WKScriptMessageHandler {
    private let bar = UITabBar()
    private let plus = UIButton(type: .system)
    private let accent = UIColor(red: 0.42, green: 0.28, blue: 0.94, alpha: 1)

    override func capacitorDidLoad() {
        // the page can swap the home screen icon on any iOS version
        webView?.configuration.userContentController.add(self, name: "icon")
        guard #available(iOS 26.0, *), let web = webView else { return }

        let content = web.configuration.userContentController
        content.addUserScript(WKUserScript(source: "window.nativeBar=true;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        content.add(self, name: "bar")

        let tabs = [("Dashboard", "square.grid.2x2.fill"), ("History", "clock.fill"), ("Profile", "person.crop.circle.fill")]
        bar.items = tabs.enumerated().map { UITabBarItem(title: $1.0, image: UIImage(systemName: $1.1), tag: $0) }
        bar.selectedItem = bar.items?.first
        bar.tintColor = accent
        bar.delegate = self

        var style = UIButton.Configuration.prominentGlass()
        style.image = UIImage(systemName: "plus", withConfiguration: UIImage.SymbolConfiguration(pointSize: 24, weight: .semibold))
        style.cornerStyle = .capsule
        style.baseBackgroundColor = accent
        style.baseForegroundColor = .white
        plus.configuration = style
        plus.accessibilityLabel = "Add new loan"
        plus.addAction(UIAction { [weak self] _ in self?.run("document.getElementById('add').click()") }, for: .touchUpInside)

        for item in [bar, plus] as [UIView] {
            item.translatesAutoresizingMaskIntoConstraints = false
            item.isHidden = true
            view.addSubview(item)
        }
        NSLayoutConstraint.activate([
            bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -76),
            // same height off the screen edge as the system apps
            bar.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            bar.heightAnchor.constraint(equalToConstant: 83),
            plus.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -21),
            plus.centerYAnchor.constraint(equalTo: bar.topAnchor, constant: 31),
            plus.widthAnchor.constraint(equalToConstant: 62),
            plus.heightAnchor.constraint(equalToConstant: 62)
        ])
    }

    private func run(_ js: String) {
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        run("nativeTab(\(item.tag))")
    }

    // the web page says which tab is open, and when the bar must get out of the way
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "icon" {
            let chosen = message.body as? String ?? ""
            let name: String? = chosen.isEmpty ? nil : "AppIcon-" + chosen
            let app = UIApplication.shared
            if app.supportsAlternateIcons && app.alternateIconName != name { app.setAlternateIconName(name, completionHandler: nil) }
            return
        }
        guard let state = message.body as? [String: Any] else { return }
        let hidden = state["hidden"] as? Bool ?? false
        let theme: UIUserInterfaceStyle = (state["dark"] as? Bool ?? false) ? .dark : .light
        bar.isHidden = hidden
        plus.isHidden = hidden
        // "#rrggbb" from the page's chosen colour theme
        if let hex = state["accent"] as? String, hex.count == 7, let value = Int(hex.dropFirst(), radix: 16) {
            let color = UIColor(red: CGFloat((value >> 16) & 255) / 255, green: CGFloat((value >> 8) & 255) / 255, blue: CGFloat(value & 255) / 255, alpha: 1)
            bar.tintColor = color
            if #available(iOS 15.0, *) { plus.configuration?.baseBackgroundColor = color }
        }
        // tab names in the chosen language
        if let titles = state["titles"] as? [String], let items = bar.items, titles.count == items.count {
            for (index, item) in items.enumerated() { item.title = titles[index] }
        }
        bar.overrideUserInterfaceStyle = theme
        plus.overrideUserInterfaceStyle = theme
        if let tab = state["tab"] as? Int, let items = bar.items, items.indices.contains(tab) {
            bar.selectedItem = items[tab]
        }
    }
}
