import ActivityKit
import UIKit

@MainActor
final class LiveTimer {
    static let shared = LiveTimer()

    private typealias TimerActivity = Activity<MinuteAttributes>
    private typealias Snapshot = (id: String, state: MinuteAttributes.ContentState)
    private var desired: Snapshot?
    private var worker: Task<Void, Never>?
    private var revision = 0
    private var presentedID: String?

    private init() {}

    func sync(_ timer: MinuteTimer?, onCall: Bool = false) {
        desired = timer.map {
            ($0.id, .init(runningSince: $0.runningSince, elapsedMs: $0.elapsedMs, onCall: onCall))
        }
        revision &+= 1
        guard worker == nil else { return }
        worker = Task {
            var applied: Int
            repeat {
                applied = revision
                await reconcile()
            } while applied != revision
            worker = nil
        }
    }

    func flush() async {
        await worker?.value
    }

    private func reconcile() async {
        var match: TimerActivity?
        let snapshot = desired
        for activity in TimerActivity.activities {
            if activity.attributes.timerID == snapshot?.id && match == nil {
                match = activity
            } else {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }

        guard let snapshot, desired?.id == snapshot.id else {
            presentedID = nil
            return
        }
        let content = ActivityContent(state: snapshot.state, staleDate: nil)
        if let match {
            presentedID = snapshot.id
            if match.content.state != snapshot.state {
                await match.update(content)
            }
            return
        }

        // Respect a dismissed activity until the next session.
        guard presentedID != snapshot.id,
              UIApplication.shared.applicationState == .active,
              ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let attributes = MinuteAttributes(timerID: snapshot.id)
        if (try? TimerActivity.request(attributes: attributes, content: content)) != nil {
            presentedID = snapshot.id
        }
    }
}
