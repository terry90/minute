import XCTest

final class MinuteUITests: XCTestCase {
    @MainActor
    func testEmbeddedAppOpensInFrench() {
        let app = XCUIApplication()
        app.launch()
        let page = app.webViews.firstMatch
        XCTAssertTrue(page.waitForExistence(timeout: 10))
        let action = page.descendants(matching: .any)
            .matching(NSPredicate(format: "label == %@ OR label == %@", "Ajouter un client", "Clients"))
            .firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 15))
    }
}
