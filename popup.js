// popup.js
const status = document.getElementById("status");
document.getElementById("hello").addEventListener("click", async () => {
	try {
		const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
		if (!tab?.id) throw new Error("No active tab");
		await chrome.scripting.executeScript({
			target: { tabId: tab.id },
			func: () => {
				alert("triChromeTools popup says hello!");
			},
		});
		status.textContent = "Message sent to page.";
	} catch (e) {
		console.error(e);
		status.textContent = "Failed: " + String(e.message || e);
	}
});
