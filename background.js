// background.js (service worker)
// MV3 service worker entry. Uses module syntax if needed.

chrome.action.onClicked.addListener(async (tab) => {
	if (!tab.id) return;

	// Inject code into all frames
	chrome.scripting.executeScript({
		target: { tabId: tab.id, allFrames: true },
		files: ["content.js"],
	});
});

// The function to be injected. This will run in the frame's context.
function runInjectedScript() {
	console.log("Script successfully injected into the frame!");

	// This will now correctly log the function
	console.log(window);
	console.log(window.fieldListItemClickEventHandler);

	// You can now call the function directly
	// window.fieldListItemClickEventHandler();
}

// Listener that gets a message from your content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	console.log(message);
	console.log(sender);
	if (sender.frameId) {
		// Execute the script in the specified frame
		chrome.scripting.executeScript({
			target: { tabId: sender.tab.id, frameIds: [sender.frameId] },
			func: () => {
				// This code is executed as a string.
				console.log("String-injected script is running!");
				console.log(window);
			},
		});
		sendResponse({ status: "done" });
	}
});
