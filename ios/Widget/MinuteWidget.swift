import ActivityKit
import AppIntents
import Foundation
import SwiftUI
import WidgetKit

private let forest = Color(red: 0.02, green: 0.21, blue: 0.19)
private let mint = Color(red: 0.75, green: 0.97, blue: 0.83)

private struct TimerText: View {
    let state: MinuteAttributes.ContentState

    var body: some View {
        Group {
            if let date = state.countedFrom {
                Text(timerInterval: date...Date.distantFuture, countsDown: false)
            } else {
                Text(verbatim: state.pausedTime)
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .monospacedDigit()
    }
}

private struct ActivityControl: View {
    let context: ActivityViewContext<MinuteAttributes>

    var body: some View {
        if context.state.onCall {
            Label("En appel", systemImage: "phone.fill")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(mint)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        } else {
            let paused = context.state.runningSince == nil
            let action = InterruptionIntent(timerID: context.attributes.timerID, state: context.state)
            Button(intent: action) {
                HStack(spacing: 8) {
                    Image(systemName: paused ? "play.fill" : "pause.fill")
                    Text(paused ? "Reprendre" : "Pause")
                }
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .foregroundStyle(forest)
                .padding(.horizontal, 16)
                .frame(minHeight: 44)
                .background(mint, in: Capsule())
            }
            .buttonStyle(.plain)
        }
    }
}

private struct ActivitySummary: View {
    let context: ActivityViewContext<MinuteAttributes>

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Label("Minute", systemImage: "timer")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(mint)
                    .lineLimit(1)
                TimerText(state: context.state)
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(.white)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            ActivityControl(context: context)
                .frame(maxWidth: 140, alignment: .trailing)
        }
    }
}

@main
struct MinuteWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MinuteAttributes.self) { context in
            ActivitySummary(context: context)
                .padding(16)
                .activityBackgroundTint(forest)
                .activitySystemActionForegroundColor(mint)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) {
                    ActivitySummary(context: context)
                        .padding(.horizontal, 8)
                }
            } compactLeading: {
                indicator(context.state)
            } compactTrailing: {
                TimerText(state: context.state)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(mint)
                    .multilineTextAlignment(.trailing)
                    .frame(width: 56)
            } minimal: {
                indicator(context.state)
            }
            .keylineTint(mint)
        }
    }

    private func indicator(_ state: MinuteAttributes.ContentState) -> some View {
        Image(systemName: state.runningSince == nil ? "pause.fill" : "timer")
            .foregroundStyle(mint)
            .accessibilityLabel(state.runningSince == nil ? "En pause" : "Chrono en cours")
    }
}
