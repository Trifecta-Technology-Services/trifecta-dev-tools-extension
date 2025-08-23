// Copyright (c) 2025 Trifecta Technology Services Ltd. All rights reserved.
// background.js (service worker)
// MV3 service worker entry. Uses module syntax if needed.

/**
 * This function is injected into the page context using the chrome.scripting API
 */
function _injected() {
	// Event used to trigger clicks on the report builder tabs
	const clickEvent = new MouseEvent("mousedown", {
		bubbles: true,
		cancelable: true,
		view: window
	});

	/**
	 * Called when the query builder is loaded by the #contentFrame element in the TRIRIGA Report Builder
	 * `queryBuilderLoaded` is injected into the page and called by the code at the bottom of the `_injected` function
	 */
	function queryBuilderLoaded() {
		// Get the relevant frame containing the elements of the query builder
		let mainFrame = top.window.document.querySelector("#frameMain").contentWindow.document;
		let queryBuilderFrame = mainFrame.querySelector("#contentFrame");
		let queryBuilder = queryBuilderFrame.contentWindow;

		// This function runs twice. Once when the columns tab is loaded and again when the filters tab is loaded
		// Get fields indicates it's the columns tab and `displayFields` should be populated
		if (shouldGetFields === true) {
			displayFields = queryBuilder.document.querySelectorAll("input[type='checkbox']:checked");
			mainFrame.getElementById("mainTabPanel__tabId_3").dispatchEvent(clickEvent);
			shouldGetFields = false;
		} else if (typeof displayFields === "object" && displayFields.length > 0) {
			// Once displayFields is populated, use the contents to copy the display fields into user filters
			displayFields.forEach((field) => {
				field.checked = false;
				// Clear the display fields from the user filters
				// Set them to false TWICE (because TRIRIGA!)
				queryBuilder.fieldListItemClickEventHandler(queryBuilder.runtimeFiltersWidget, field);
				queryBuilder.fieldListItemClickEventHandler(queryBuilder.runtimeFiltersWidget, field);
			});
			displayFields.forEach((field) => {
				// Add the display fields to the user filters
				field.checked = true;
				queryBuilder.fieldListItemClickEventHandler(queryBuilder.runtimeFiltersWidget, field);
			});
			displayFields = undefined;
			queryBuilderFrame.removeEventListener("load", queryBuilderLoaded);
		}
	}

	// This code executed when `_injected` is injected into the page by the debugger
	// Get the relevant frame containing the elements of the query builder
	const mainFrame = top.window.document.querySelector("#frameMain").contentWindow.document;
	const queryBuilderFrame = mainFrame.querySelector("#contentFrame");

	// Add `queryBuilderLoaded` as a listener for when the query builder frame loads
	queryBuilderFrame.addEventListener("load", queryBuilderLoaded);

	// Tell `queryBuilderLoaded` to get the fields when the `Columns` tab is loaded
	shouldGetFields = true;
	mainFrame.getElementById("mainTabPanel__tabId_2").dispatchEvent(clickEvent);
}

/**
 * Listens for messages from the content script.
 * Messages are sent when the `Columns to User Filters` button is clicked
 *
 * @param {object} message - The message object sent from the content script
 * @param {object} sender - The sender of the message
 * @param {function} sendResponse - Callback function
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	// Store the sender details, used to attach/detach the debugger
	const tabId = sender.tab.id;

	// Always attach, run, and detach for each click
	chrome.debugger.attach({ tabId: tabId }, "1.3", () => {
		// If the debugger fails to attach, display an error message and stop the process
		if (chrome.runtime.lastError) {
			console.error("Debugger attach failed:", chrome.runtime.lastError);
			sendResponse({ status: "attach_failed" });
			return;
		}
		// Tell the debugger to inject the script
		chrome.debugger.sendCommand(
			{ tabId: tabId },
			"Runtime.evaluate",
			{
				// Inject the `_injected` function into the page
				expression: `(${_injected.toString()})();`
			},
			() => {
				// Error handling
				if (chrome.runtime.lastError) {
					console.error("Debugger script failed:", chrome.runtime.lastError);
				}
				// Detach the debugger once the script has executed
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
