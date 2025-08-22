// background.js (service worker)
// MV3 service worker entry. Uses module syntax if needed.

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	const tabId = sender.tab.id;
	const frameId = sender.frameId;
	console.info(message.action);

	switch (message.action) {
		case "copyColumnsToUserFilters":
			chrome.debugger.sendCommand({ tabId: tabId }, "Runtime.evaluate", {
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
			});
			break;
	}
});

// Attach to the debugger
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	if (message.action !== "attachDebugger") return;

	const tabId = sender.tab.id;
	const frameId = sender.frameId;

	// Attach to the tab's debugger
	chrome.debugger.attach({ tabId: tabId }, "1.3", () => {
		// Enable the runtime domain to get execution context IDs
		chrome.debugger.sendCommand({ tabId: tabId }, "Runtime.enable", () => {
			console.log("Debugger attached to tab", tabId);
		});
		// Enable the runtime domain
		chrome.debugger.sendCommand({ tabId: tabId }, "Runtime.enable", () => {
			// Listen for new execution contexts
			chrome.debugger.onEvent.addListener(function onContextCreated(source, method, params) {
				if (source.tabId !== tabId || method !== "Runtime.executionContextCreated") {
					return;
				}

				// Find the new context for our frame
				if (params.context.auxData.frameId === frameId) {
					const contextId = params.context.id;

					// Execute the script
					chrome.debugger.sendCommand(
						{ tabId: tabId },
						"Runtime.evaluate",
						{
							expression: `console.log("hello world")`,
							contextId: contextId,
						},
						(result) => {
							console.log("Debugger executed script:", result);
							// chrome.debugger.detach({ tabId: tabId });
							// chrome.debugger.onEvent.removeListener(onContextCreated);
						}
					);
				}
			});
		});
	});
	sendResponse({ status: "success" });
});
