// content.js

// Run specific code when URL contains `reportTemplateFrameSet.jsp`
(() => {
	try {
		const target = "reportTemplateFrameSet.jsp";
		if (!location.href.includes(target)) return;

		console.log("triChromeTools: matched URL ->", target);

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

		// Example UI cue specific to the target page
		const tagId = "trichrome-tools-report-tag";
		if (!document.getElementById(tagId)) {
			const el = document.createElement("div");
			el.id = tagId;
			el.textContent = "Columns to User Filters";
			el.style.cssText = [
				"position:fixed",
				"top:10px",
				"left:10px",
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
