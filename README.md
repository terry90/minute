# Minute

Minute tracks time by client on iPhone. Start a timer, log past work, or split a phone call out of an existing session. At the end of the month, review each client’s time and share a PDF from the phone.

The app works offline without an account or a server. The interface and client reports are in French. Use English for code, comments, test names, and documentation. Keep user-facing strings in French, including their expected values in tests.

## Run locally

Use Node.js 22.12 or later. From the repository root, install the dependencies and build the offline interface.

```sh
npm ci
npm run build
```

Open `dist/index.html` in a browser to try the app offline, or run `npm run dev` for live development. The browser keeps its own data in local storage. Call detection and Lock Screen controls require the iPhone app.

To personalize the greeting and initial report signature, set `VITE_DISPLAY_NAME=Camille` in a local `.env.local` file before building. Git ignores the file, but the compiled app includes the value. Leave it unset for public builds. You can change the report signature in the app at any time.

## Run on iPhone

Minute targets iOS 17 and later. Use a Mac with Xcode 16 or later and an SDK compatible with your device.

1. Run `npm run build` before opening Xcode and after each change to the web interface. Xcode bundles the generated `dist/index.html`.
2. Open [ios/Minute.xcodeproj](ios/Minute.xcodeproj) and select the **Minute** scheme.
3. For a physical device, choose the same development team under **Signing & Capabilities** for both **Minute** and **MinuteWidget**. If the bundle identifiers are unavailable, replace `fr.minute.suivi` with a unique identifier and keep the `.widget` suffix on the extension.
4. Choose an iPhone or iPhone simulator as the destination and select **Run**.

### Try a simulator build from GitHub Actions

Open a successful [Minute run](https://github.com/terry90/minute/actions/workflows/ios.yml) and download the **Minute-simulator** artifact. Extract the download, then unzip `Minute.app.zip` and drag `Minute.app` onto a running iPhone simulator on your Mac. GitHub retains the artifact for seven days. A physical iPhone requires a signed build from Xcode.

## Track work

A client name is enough to get started. With one active client, the timer starts immediately. At the end of a session, enter a subject or leave it for later. The journal lets you filter unfinished entries, edit durations, and add past work by date.

For an outgoing call to a third party, choose the client and start the call timer before dialing. Stop it when you finish. This includes time spent on hold.

### Handle interruptions

Minute keeps Apple’s Phone app as the default dialer. It has no access to caller numbers, contacts, or call history, and it records no audio.

When iOS delivers both call events, Minute pauses the active work timer on connection and resumes it at hang-up. You decide how to account for the interruption.

- **Personal calls.** The interrupted client’s time stays reduced. Minute discards the call entry.
- **Work calls.** Select a client to save a separate activity. Overlapping calls count as one interruption. A call timed manually does not generate a duplicate.
- **Deferred decisions.** The interruption stays pending and is excluded from reports until assigned.

If iOS suspends the app, Minute can miss a call or its end. With Live Activities enabled, use the Lock Screen pause and resume controls to mark an interruption manually. The phone may require authentication.

If you miss an interruption, deduct its duration from the running timer or a completed journal entry, then assign it once. If no timer was running, add the call as a past activity. When the end time is uncertain, verify the duration before assigning it. Return any remaining time to the interrupted client only if you resumed their work.

## Manage hours and reports

Choose hourly tracking, a monthly allowance, or a prepaid balance for each client. Set the starting month and the low-balance warning threshold. Monthly plans can carry forward unused hours. To top up prepaid hours, increase the total credit by the amount purchased.

Balances use actual time, including the running timer. Reports include completed entries only. The session start date determines the reporting month, even if work continues past midnight.

Select a client and month, complete any missing subjects, and choose individual entries or daily groups. Optional rounding applies to each entry before grouping. For example, with 15-minute rounding, a 31-minute session appears as 45 minutes on the report and consumes 31 minutes of the allowance.

Review the PDF before sharing it. Regenerating a past report uses the current signature and rounding settings, so keep copies of PDFs already sent. Invoicing stays separate.

## Storage and backups

The Swift host stores data locally using iOS file protection and atomic writes. Timers use timestamps and can survive a reload. The host saves call events and Lock Screen actions until the interface acknowledges them.

Export a backup from Settings before reinstalling the app or transferring data. The **unencrypted JSON file** contains client names, activities, subjects, pending calls, and settings. Store it privately. Finish any active timer or call first. Restoring a backup replaces the destination’s data after confirmation.

## Project structure

| Path | Responsibility |
| --- | --- |
| [src/](src/) | React and TypeScript interface, time accounting, balances, backups, and PDF generation |
| [ios/App/](ios/App/) | Local WKWebView, CallKit observation, persistence, and native sharing |
| [ios/Shared/](ios/Shared/) and [ios/Widget/](ios/Widget/) | Live Activity state and Lock Screen controls |
| [tests/](tests/), [ios/Tests/](ios/Tests/), and [ios/UITests/](ios/UITests/) | Unit, browser, native bridge, Swift, and simulator tests |

The offline HTML file includes the fonts, libraries, and dependency license notices.

## Verification

Build the interface first. The browser tests exercise the compiled file. The WebKit test simulates native messages.

```sh
npm test
npx playwright install chromium webkit
npm run e2e
node --test ios/Tests/Bridge.mjs
```

To use an existing Chrome installation, set `CHROME_BIN` to its executable path. To check native persistence, event ordering, and recovery with a Swift toolchain, run the standalone ledger tests.

```sh
swiftc -swift-version 5 ios/App/TimeLedger.swift ios/Tests/TimeLedgerTests.swift -o dist/TimeLedgerTests
dist/TimeLedgerTests
```

The [CI workflow](.github/workflows/ios.yml) runs browser checks on Linux and Swift and Xcode tests on macOS. The simulator test launches the app and checks that the French interface loads. The workflow also verifies the embedded HTML, widget, and privacy manifests.

Before relying on a physical iPhone for client work, test with fictional data.

- Answer a call during a timed session. Check the deduction for both a personal call and a call assigned to another client.
- Pause and resume from the Lock Screen. Check that the interruption appears once. Repeat with Live Activities disabled and after a forced quit to check manual recovery.
- Complete a missing subject, review pending calls, and compare the shared PDF with its preview.
- Export and restore a backup, relaunch the app, and verify the client balances.
