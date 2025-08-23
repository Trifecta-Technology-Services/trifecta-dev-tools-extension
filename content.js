// content.js

// Run specific code when URL contains `reportTemplateFrameSet.jsp`
(() => {
	try {
		const target = "reportTemplateFrameSet.jsp";
		if (!location.href.includes(target)) return;

		/**
		 * Sends the message to the service worker (background.js) to copy columns to user filters
		 */
		function copyColumnsToUserFilters() {
			chrome.runtime.sendMessage({ action: "copyColumnsToUserFilters" }, (response) => {
				if (chrome.runtime.lastError) {
					console.error("triChromeTools: error sending message", chrome.runtime.lastError);
				} else if (response && response.error) {
					console.error("triChromeTools: error in response", response.error);
				} else {
					console.log("triChromeTools: message sent successfully", response);
				}
			});
		}

		// Button displayed on the report builder
		const ID_BUTTON = "button-columns-to-filters";
		if (!document.getElementById(ID_BUTTON)) {
			const button = document.createElement("div");
			button.id = ID_BUTTON;
			button.textContent = "Columns to User Filters";
			button.onclick = copyColumnsToUserFilters;
			document.documentElement.appendChild(button);
		}
	} catch (err) {
		console.error("triChromeTools: error in URL-specific logic", err);
	}
})();
