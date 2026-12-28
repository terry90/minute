import ActivityKit
import Foundation

struct MinuteAttributes: ActivityAttributes {
    let timerID: String

    struct ContentState: Codable, Hashable {
        let runningSince: Double?
        let elapsedMs: Double
        let onCall: Bool

        var countedFrom: Date? {
            runningSince.map { Date(timeIntervalSince1970: ($0 - elapsedMs) / 1_000) }
        }

        var pausedTime: String {
            let seconds = Int(elapsedMs / 1_000)
            let minutes = (seconds / 60) % 60
            if seconds < 3_600 {
                return String(format: "%d:%02d", minutes, seconds % 60)
            }
            return String(format: "%d:%02d:%02d", seconds / 3_600, minutes, seconds % 60)
        }
    }
}
