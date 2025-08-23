// background.js (service worker)
// MV3 service worker entry. Uses module syntax if needed.

// A global object to keep track of attached debugger tabs
let attachedDebuggers = {};

function _injected() {
	const clickEvent = new MouseEvent("mousedown", {
		bubbles: true,
		cancelable: true,
		view: window,
	});

	function queryBuilderLoaded() {
		// Get the relevant frame containing the elements of the query builder
		let mainFrame = top.window.document.querySelector("#frameMain").contentWindow.document;
		let queryBuilderFrame = mainFrame.querySelector("#contentFrame");
		let queryBuilder = queryBuilderFrame.contentWindow;
		if (shouldGetFields === true) {
			displayFields = queryBuilder.document.querySelectorAll("input[type='checkbox']:checked");
			mainFrame.getElementById("mainTabPanel__tabId_3").dispatchEvent(clickEvent);
			shouldGetFields = false;
		} else if (typeof displayFields === "object" && displayFields.length > 0) {
			// Clear all the display fields from the filter
			displayFields.forEach((field) => {
				field.checked = false;
				// Clear the display fields from the user filters
				// Set them to false TWICE (because TRIRIGA!)
				queryBuilder.fieldListItemClickEventHandler(queryBuilder.runtimeFiltersWidget, field);
				queryBuilder.fieldListItemClickEventHandler(queryBuilder.runtimeFiltersWidget, field);
			});
			displayFields.forEach((field) => {
				field.checked = false;
				// Add the display fields to the user filters
				field.checked = true;
				queryBuilder.fieldListItemClickEventHandler(queryBuilder.runtimeFiltersWidget, field);
			});
			displayFields = undefined;
			queryBuilderFrame.removeEventListener("load", queryBuilderLoaded);
		}
	}

	// Get the relevant frame containing the elements of the query builder
	const mainFrame = top.window.document.querySelector("#frameMain").contentWindow.document;
	const queryBuilderFrame = mainFrame.querySelector("#contentFrame");
	queryBuilderFrame.addEventListener("load", queryBuilderLoaded);
	shouldGetFields = true;
	mainFrame.getElementById("mainTabPanel__tabId_2").dispatchEvent(clickEvent);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	const tabId = sender.tab.id;
	const frameId = sender.frameId;

	// Always attach, run, and detach for each click
	chrome.debugger.attach({ tabId: tabId }, "1.3", () => {
		if (chrome.runtime.lastError) {
			console.error("Debugger attach failed:", chrome.runtime.lastError);
			sendResponse({ status: "attach_failed" });
			return;
		}
		chrome.debugger.sendCommand(
			{ tabId: tabId },
			"Runtime.evaluate",
			{
				expression: `(${_injected.toString()})();`,
			},
			() => {
				if (chrome.runtime.lastError) {
					console.error("Debugger script failed:", chrome.runtime.lastError);
				}
				chrome.debugger.detach({ tabId: tabId }, () => {
					if (chrome.runtime.lastError) {
						console.error("Debugger detach failed:", chrome.runtime.lastError);
					}
					sendResponse({ status: "done" });
				});
			}
		);
	});

	// Indicate async response
	return true;
});

// A listener to clean up if the tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
	if (attachedDebuggers[tabId]) {
		chrome.debugger.detach({ tabId: tabId });
		delete attachedDebuggers[tabId];
	}
});
