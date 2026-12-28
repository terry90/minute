import Foundation

struct MinuteEvent: Codable, Equatable {
    enum Kind: String, Codable {
        case callStart, callEnd, pause, resume
    }

    var id = UUID().uuidString
    let type: Kind
    let at: Double
    var timerId: String?
    var callId: String?
    var unknownDuration: Bool?
}

struct MinuteTimer: Codable {
    let id: String
    let startedAt: Double
    var elapsedMs: Double
    var runningSince: Double?
    var pausedAt: Double?
    var reason: String?
    var kind: String?

    mutating func pause(at: Double, reason: String) {
        guard let since = runningSince, at >= since else { return }
        elapsedMs += at - since
        pausedAt = at
        runningSince = nil
        self.reason = reason
    }

    mutating func resume(at: Double) {
        guard runningSince == nil else { return }
        runningSince = at
        pausedAt = nil
        reason = nil
    }
}

enum LedgerError: Error {
    case unsupportedData, staleControl
}

struct MinuteProjection: Decodable {
    struct Call: Decodable {
        let ids: [String]
        let start: Double
    }

    var version = 1
    var timer: MinuteTimer?
    var call: Call?

    mutating func apply(_ event: MinuteEvent) {
        switch event.type {
        case .callStart:
            guard let id = event.callId, call == nil, timer?.kind != "call", timer?.reason != "break" else { return }
            call = Call(ids: [id], start: event.at)
            timer?.pause(at: event.at, reason: "call")
        case .callEnd:
            guard let id = event.callId, let active = call, active.ids.contains(id) else { return }
            call = nil
            if timer?.reason == "call" { timer?.resume(at: max(event.at, active.start)) }
        case .pause, .resume:
            guard call == nil, event.timerId == timer?.id else { return }
            if event.type == .pause {
                timer?.pause(at: event.at, reason: "break")
            } else if let paused = timer?.pausedAt, event.at >= paused, timer?.reason != "call" {
                timer?.resume(at: event.at)
            }
        }
    }

    func toggle(id: String, expectedSince: Double?, expectedElapsed: Double, at: Double) throws -> MinuteEvent {
        guard call == nil, let timer, timer.id == id, timer.runningSince == expectedSince,
              timer.elapsedMs == expectedElapsed else { throw LedgerError.staleControl }
        return MinuteEvent(type: expectedSince == nil ? .resume : .pause, at: at, timerId: id)
    }
}

struct TimeLedger {
    private struct Record: Codable {
        var data: String?
        var events: [MinuteEvent] = []
    }

    private let file: URL
    private var record: Record
    private(set) var projection: MinuteProjection

    var data: String? { record.data }
    var events: [MinuteEvent] { record.events }

    init(file: URL) throws {
        self.file = file
        do {
            record = try JSONDecoder().decode(Record.self, from: Data(contentsOf: file))
        } catch CocoaError.fileReadNoSuchFile {
            record = Record()
        }
        projection = try Self.project(record)
    }

    // Widget actions and CallKit can reach this process before the web view runs.
    private static func project(_ record: Record) throws -> MinuteProjection {
        var result = MinuteProjection()
        if let data = record.data {
            result = try JSONDecoder().decode(MinuteProjection.self, from: Data(data.utf8))
            guard result.version == 1 else { throw LedgerError.unsupportedData }
        }
        for event in record.events { result.apply(event) }
        return result
    }

    mutating func append(_ event: MinuteEvent) throws {
        var next = record
        next.events.append(event)
        var projected = projection
        projected.apply(event)
        try commit(next, projected)
    }

    mutating func save(data: String, ack: Set<String>) throws {
        let next = Record(data: data, events: events.filter { !ack.contains($0.id) })
        try commit(next, Self.project(next))
    }

    private mutating func commit(_ next: Record, _ projected: MinuteProjection) throws {
        let encoded = try JSONEncoder().encode(next)
        try encoded.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        record = next
        projection = projected
    }
}

struct CallBoundary {
    private var connected = false

    // Count overlapping calls once. Never infer a start from an already active call.
    mutating func transition(connected: Bool, observed: Bool, state: MinuteProjection, at: Double) -> MinuteEvent? {
        let wasConnected = self.connected
        self.connected = connected
        if connected {
            guard !wasConnected, observed, state.call == nil, state.timer?.kind != "call",
                  state.timer?.reason != "break" else { return nil }
            return MinuteEvent(type: .callStart, at: at, callId: UUID().uuidString)
        }
        guard let id = state.call?.ids.first else { return nil }
        return MinuteEvent(type: .callEnd, at: at, callId: id, unknownDuration: !observed)
    }
}
