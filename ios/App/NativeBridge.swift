import UIKit
import WebKit

@MainActor
final class NativeBridge: NSObject, WKScriptMessageHandlerWithReply {
    private weak var presenter: UIViewController?
    private let document: URL

    init(presenter: UIViewController, document: URL) {
        self.presenter = presenter
        self.document = document
    }

    private typealias Reply = @MainActor @Sendable (Any?, String?) -> Void

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame,
              message.webView?.url?.standardizedFileURL == document.standardizedFileURL,
              let body = message.body as? [String: Any], let operation = body["op"] as? String else {
            replyHandler(nil, "Unauthorized bridge request.")
            return
        }

        let store = MinuteStore.shared
        do {
            switch operation {
            case "load", "events":
                let snapshot = try store.read()
                let events = try JSONSerialization.jsonObject(with: JSONEncoder().encode(snapshot.events))
                if operation == "load" {
                    let contents: Any = snapshot.data as Any? ?? NSNull()
                    replyHandler(["data": contents, "events": events], nil)
                } else {
                    replyHandler(events, nil)
                }
            case "save":
                guard let data = body["data"] as? String, let ack = body["ack"] as? [String] else {
                    throw LedgerError.unsupportedData
                }
                try store.save(data: data, ack: ack)
                replyHandler(true, nil)
            case "share":
                try share(body, reply: replyHandler)
            default:
                replyHandler(nil, "Unknown bridge operation.")
            }
        } catch {
            if operation == "share" {
                replyHandler(nil, "Could not prepare the file for sharing.")
            } else {
                replyHandler(nil, "Could not access Minute data.")
            }
        }
    }

    private static let staging = FileManager.default.temporaryDirectory.appendingPathComponent("Minute-Exports")

    static func removePreviousExports() {
        try? FileManager.default.removeItem(at: staging)
    }

    private func share(_ body: [String: Any], reply: @escaping Reply) throws {
        guard let presenter, presenter.presentedViewController == nil,
              let name = body["name"] as? String, name == (name as NSString).lastPathComponent,
              !name.hasPrefix("."), let base64 = body["base64"] as? String else {
            throw LedgerError.unsupportedData
        }
        let isPDF = name.lowercased().hasSuffix(".pdf")
        let maxBytes = (isPDF ? 32 : 16) * 1024 * 1024
        guard isPDF || name.lowercased().hasSuffix(".json"),
              base64.utf8.count <= 4 * ((maxBytes + 2) / 3),
              let data = Data(base64Encoded: base64), data.count <= maxBytes,
              !isPDF || data.starts(with: "%PDF-".utf8) else { throw LedgerError.unsupportedData }

        let directory = Self.staging.appendingPathComponent(UUID().uuidString)
        let file = directory.appendingPathComponent(name)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, completed, _, error in
            try? FileManager.default.removeItem(at: directory)
            Task { @MainActor in
                if error == nil {
                    reply(completed, nil)
                } else {
                    reply(nil, "File sharing failed.")
                }
            }
        }
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = presenter.view
            popover.sourceRect = presenter.view.bounds
        }
        presenter.present(sheet, animated: true)
    }
}
