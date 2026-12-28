import CallKit
import UIKit

@MainActor
final class CallMonitor: NSObject, CXCallObserverDelegate {
    private let observer = CXCallObserver()
    private var boundary = CallBoundary()
    private var inBackground = false

    override init() {
        super.init()
        observer.setDelegate(self, queue: .main)
        update(connected: connected, observed: false)
    }

    private var connected: Bool {
        observer.calls.contains { $0.hasConnected && !$0.hasEnded }
    }

    func enteredBackground() {
        inBackground = true
    }

    func becameActive() {
        update(connected: connected, observed: !inBackground)
        inBackground = false
    }

    nonisolated func callObserver(_ callObserver: CXCallObserver, callChanged call: CXCall) {
        MainActor.assumeIsolated {
            let another = observer.calls.contains {
                $0.uuid != call.uuid && $0.hasConnected && !$0.hasEnded
            }
            update(connected: another || (call.hasConnected && !call.hasEnded), observed: !inBackground)
        }
    }

    private func update(connected: Bool, observed: Bool) {
        let store = MinuteStore.shared
        guard let projection = try? store.read().projection else { return }
        var next = boundary
        if let event = next.transition(connected: connected, observed: observed,
                                       state: projection, at: MinuteStore.now) {
            do {
                try store.enqueue(event)
            } catch {
                return
            }
        }
        boundary = next
    }
}
