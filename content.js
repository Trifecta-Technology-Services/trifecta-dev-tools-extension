// content.js

// Run specific code when URL contains `reportTemplateFrameSet.jsp`
(() => {
	try {
		const target = "reportTemplateFrameSet.jsp";
		if (!location.href.includes(target)) return;

		console.log("triChromeTools: matched URL ->", target);

		function copyColumnsToUserFilters() {
			chrome.runtime.sendMessage({ action: "copyColumnsToUserFilters" }, (response) => {
				if (chrome.runtime.lastError) {
					console.error("triChromeTools: error sending message", chrome.runtime.lastError);
				}
			});
		}

		// Example UI cue specific to the target page
		const tagId = "trichrome-tools-report-tag";
		if (!document.getElementById(tagId)) {
			const el = document.createElement("div");
			el.id = tagId;
			el.textContent = "Columns to User Filters";
			el.style.cssText = [
				"position:fixed",
				"top:27px",
				"left:577px",
				"background:#0a7",
				"color:#fff",
				"padding:6px 10px",
				"border-radius:6px",
				"font:12px/1.4 system-ui, -apple-system, Segoe UI, Roboto, Arial",
				"z-index:2147483647",
				"box-shadow:0 2px 8px #0004",
				"cursor: pointer",
				"user-select: none",
			].join(";");
			el.onclick = copyColumnsToUserFilters;
			document.documentElement.appendChild(el);
		}

		// chrome.runtime.sendMessage({ action: "attachDebugger" });

		{
			// Place your custom logic here
			// e.g., interact with frames, auto-fill fields, or trigger actions
			// function runCustomReportLogic() { /* ... */ }
			// runCustomReportLogic();
		}
	} catch (err) {
		console.error("triChromeTools: error in URL-specific logic", err);
	}
})();
