import Foundation

@MainActor
final class MinuteStore {
    static let shared = MinuteStore()
    var signal: (() -> Void)?

    private var ledger: TimeLedger?

    private init() {}

    static var now: Double {
        (Date().timeIntervalSince1970 * 1000).rounded(.down)
    }

    func read() throws -> TimeLedger {
        if let ledger { return ledger }
        let directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                     appropriateFor: nil, create: true)
        let loaded = try TimeLedger(file: directory.appendingPathComponent("minute-v1.json"))
        ledger = loaded
        return loaded
    }

    func sync() {
        guard let state = try? read().projection else { return }
        LiveTimer.shared.sync(state.timer, onCall: state.call != nil)
    }

    func save(data: String, ack: [String]) throws {
        var next = try read()
        try next.save(data: data, ack: Set(ack))
        ledger = next
        sync()
    }

    func toggle(id: String, expectedSince: Double?, expectedElapsed: Double) throws {
        let event = try read().projection.toggle(id: id, expectedSince: expectedSince,
                                                 expectedElapsed: expectedElapsed, at: Self.now)
        try enqueue(event)
    }

    func enqueue(_ event: MinuteEvent) throws {
        var next = try read()
        try next.append(event)
        ledger = next
        sync()
        signal?()
    }
}
