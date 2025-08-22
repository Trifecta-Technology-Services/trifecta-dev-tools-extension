// background.js (service worker)
// MV3 service worker entry. Uses module syntax if needed.

// A global object to keep track of attached debugger tabs
let attachedDebuggers = {};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	const tabId = sender.tab.id;
	const frameId = sender.frameId;
	console.info(message.action);

	const executeScript = () => {
		console.info("Executing script...");
		chrome.debugger.sendCommand(
			{ tabId: tabId },
			"Runtime.evaluate",
			{
				expression: `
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
						}
					}

					// function copyColumnsToUserFilters() {
					// Get the relevant frame containing the elements of the query builder
					const mainFrame = top.window.document.querySelector("#frameMain").contentWindow.document;
					const queryBuilderFrame = mainFrame.querySelector("#contentFrame");
					queryBuilderFrame.addEventListener("load", queryBuilderLoaded);
					shouldGetFields = true;
					mainFrame.getElementById("mainTabPanel__tabId_2").dispatchEvent(clickEvent);
				`,
			},
			() => {
				console.info("detaching...");
				chrome.debugger.detach({ tabId: tabId });
				delete attachedDebuggers[tabId];
			}
		);
	};

	// Check if the debugger is already attached
	if (attachedDebuggers[tabId]) {
		// If it is, just run the script
		executeScript();
	} else {
		console.info("attaching debugger...");
		// If not, attach it first
		chrome.debugger.attach({ tabId: tabId }, "1.3", () => {
			if (chrome.runtime.lastError) {
				console.error("Debugger attach failed:", chrome.runtime.lastError);
				return;
			}
			// Store the tab ID to mark it as attached
			attachedDebuggers[tabId] = true;
			// Now, run the script
			executeScript();
		});
	}
});

// A listener to clean up if the tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
	if (attachedDebuggers[tabId]) {
		chrome.debugger.detach({ tabId: tabId });
		delete attachedDebuggers[tabId];
	}
});
