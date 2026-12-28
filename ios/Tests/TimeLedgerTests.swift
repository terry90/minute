import Foundation

@main
struct TimeLedgerTests {
    static let session = #"{"version":1,"timer":{"id":"a","kind":"work","startedAt":1000,"elapsedMs":500,"runningSince":2000,"reason":null},"call":null}"#
    static let onCall = #"{"version":1,"timer":{"id":"a","kind":"work","startedAt":1000,"elapsedMs":1500,"runningSince":null,"pausedAt":3000,"reason":"call"},"call":{"ids":["c"],"start":3000}}"#

    static func main() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: directory) }
        let file = directory.appendingPathComponent("ledger.json")
        try checkPersistence(file)
        try checkWidget(file)
        try checkCalls()
        try checkErrors(file)
        print("TimeLedgerTests passed")
    }

    private static func checkPersistence(_ file: URL) throws {
        var ledger = try TimeLedger(file: file)
        precondition(ledger.data == nil && ledger.events.isEmpty)
        try ledger.save(data: session, ack: [])
        let started = MinuteEvent(type: .callStart, at: 3000, callId: "c")
        let ended = MinuteEvent(type: .callEnd, at: 9000, callId: "c")
        try ledger.append(started)
        precondition(ledger.projection.timer?.runningSince == nil)
        precondition(ledger.projection.timer?.elapsedMs == 1500)
        try ledger.append(ended)

        ledger = try TimeLedger(file: file)
        precondition(ledger.data == session && ledger.events == [started, ended])
        precondition(ledger.projection.timer?.runningSince == 9000)
        try ledger.save(data: onCall, ack: [started.id])
        ledger = try TimeLedger(file: file)
        precondition(ledger.data == onCall && ledger.events == [ended])
        precondition(ledger.projection.timer?.runningSince == 9000)
        precondition(ledger.projection.call == nil)
        try ledger.save(data: session, ack: [ended.id])
        ledger = try TimeLedger(file: file)
        precondition(ledger.events.isEmpty && ledger.data == session)
    }

    private static func checkWidget(_ file: URL) throws {
        var ledger = try TimeLedger(file: file)
        let pause = try ledger.projection.toggle(id: "a", expectedSince: 2000, expectedElapsed: 500, at: 8000)
        precondition(pause.type == .pause && pause.timerId == "a")
        try ledger.append(pause)
        ledger = try TimeLedger(file: file)
        precondition(ledger.projection.timer?.elapsedMs == 6500)
        precondition(ledger.projection.timer?.reason == "break")
        let stale = try? ledger.projection.toggle(id: "a", expectedSince: 2000, expectedElapsed: 500, at: 9000)
        precondition(stale == nil)
        let wrongTimer = try? ledger.projection.toggle(id: "b", expectedSince: nil, expectedElapsed: 6500, at: 10000)
        precondition(wrongTimer == nil)
        var boundary = CallBoundary()
        precondition(boundary.transition(connected: true, observed: true, state: ledger.projection, at: 10500) == nil)
        let resume = try ledger.projection.toggle(id: "a", expectedSince: nil, expectedElapsed: 6500, at: 11000)
        try ledger.append(resume)
        precondition(resume.type == .resume && ledger.projection.timer?.runningSince == 11000)
        precondition(ledger.projection.timer?.elapsedMs == 6500)
        let replacement = session.replacingOccurrences(of: #""a""#, with: #""b""#)
        try ledger.save(data: replacement, ack: [])
        precondition(ledger.projection.timer?.runningSince == 2000)
        try ledger.save(data: onCall, ack: [pause.id, resume.id])
        let blocked = try? ledger.projection.toggle(id: "a", expectedSince: nil, expectedElapsed: 1500, at: 12000)
        precondition(blocked == nil)
    }

    private static func checkCalls() throws {
        var boundary = CallBoundary()
        var state = MinuteProjection()
        precondition(boundary.transition(connected: true, observed: false, state: state, at: 0) == nil)
        precondition(boundary.transition(connected: true, observed: true, state: state, at: 1) == nil)
        precondition(boundary.transition(connected: false, observed: true, state: state, at: 2) == nil)
        let began = boundary.transition(connected: true, observed: true, state: state, at: 3)!
        precondition(began.type == .callStart)
        state.apply(began)
        precondition(boundary.transition(connected: true, observed: true, state: state, at: 4) == nil)
        let done = boundary.transition(connected: false, observed: true, state: state, at: 5)!
        precondition(done.type == .callEnd && done.callId == began.callId && done.unknownDuration == false)
        state.apply(done)
        precondition(state.call == nil)

        var relaunched = CallBoundary()
        var interrupted = try JSONDecoder().decode(MinuteProjection.self, from: Data(onCall.utf8))
        let recovered = relaunched.transition(connected: false, observed: false, state: interrupted, at: 20000)!
        precondition(recovered.unknownDuration == true && recovered.callId == "c")
        interrupted.apply(recovered)
        precondition(interrupted.timer?.runningSince == 20000)
        precondition(relaunched.transition(connected: false, observed: true, state: interrupted, at: 21000) == nil)

        var manual = try JSONDecoder().decode(MinuteProjection.self, from: Data(session.utf8))
        manual.timer?.kind = "call"
        precondition(relaunched.transition(connected: true, observed: true, state: manual, at: 22000) == nil)
    }

    private static func checkErrors(_ file: URL) throws {
        var ledger = try TimeLedger(file: file)
        let before = try Data(contentsOf: file)
        do {
            try ledger.save(data: #"{"version":2}"#, ack: [])
            preconditionFailure("Accepted incompatible data")
        } catch LedgerError.unsupportedData {}
        let after = try Data(contentsOf: file)
        precondition(before == after && ledger.data == onCall)
        try Data("invalid".utf8).write(to: file)
        precondition((try? TimeLedger(file: file)) == nil)
        let missing = file.deletingLastPathComponent().appendingPathComponent("missing")
        var unwritable = try TimeLedger(file: missing.appendingPathComponent("ledger.json"))
        do {
            try unwritable.append(MinuteEvent(type: .callStart, at: 10, callId: "x"))
            preconditionFailure("Committed a failed transaction")
        } catch {
            precondition(unwritable.events.isEmpty && unwritable.projection.call == nil)
        }
    }
}
