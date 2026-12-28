import AppIntents
import Foundation

struct InterruptionIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Mettre en pause ou reprendre le chrono"
    static var isDiscoverable: Bool { false }

    @Parameter(title: "Session") var timerID: String
    @Parameter(title: "Début") var runningSince: Double?
    @Parameter(title: "Durée") var elapsedMs: Double

    init() {}

    init(timerID: String, state: MinuteAttributes.ContentState) {
        self.timerID = timerID
        runningSince = state.runningSince
        elapsedMs = state.elapsedMs
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        #if !WIDGET_EXTENSION
        try MinuteStore.shared.toggle(id: timerID, expectedSince: runningSince, expectedElapsed: elapsedMs)
        await LiveTimer.shared.flush()
        #endif
        return .result()
    }
}
