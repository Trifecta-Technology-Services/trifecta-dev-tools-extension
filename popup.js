// popup.js

// The panel under the toolbar icon. It says what the extension is and opens
// the settings; it deliberately shows no setting values, because the tools
// have already run on the page by the time this opens and anything shown
// here would be a second place to keep them correct.
(() => {
	const version = document.getElementById("version");

	try {
		version.textContent = `v${chrome.runtime.getManifest().version}`;
	} catch (err) {
		version.textContent = "";
	}

	document.getElementById("open-settings").addEventListener("click", () => {
		// `options_ui.open_in_tab` is set, so this lands in a new tab rather
		// than the cramped overlay Chrome uses otherwise.
		chrome.runtime.openOptionsPage();
		// The panel is closed by hand: Chrome leaves it open over the old
		// tab while the settings tab opens behind it.
		window.close();
	});
})();
