// options.js

// Drives the settings page. Values are written as they change rather than
// behind a Save button, so there is no unsaved state to lose by closing the
// tab; `status` is the only feedback that a write landed.
(() => {
	const settings = globalThis.triChromeToolsSettings;

	const toggle = document.getElementById("showUserFilterButton");
	const sizeSelect = document.getElementById("resultSize");
	const status = document.getElementById("status");
	const version = document.getElementById("version");

	const search = document.getElementById("search");
	const searchClear = document.getElementById("search-clear");
	const count = document.getElementById("count");
	const empty = document.getElementById("empty");
	const emptyTerm = document.getElementById("empty-term");
	const emptyClear = document.getElementById("empty-clear");
	const footnote = document.getElementById("footnote");

	// How long "Saved" stays up. Long enough to read, short enough that it
	// has gone before the next change.
	const STATUS_MS = 1600;
	let statusTimer = 0;

	/**
	 * Flashes a word beside the heading.
	 *
	 * @param {string} text - What to say
	 */
	function flash(text) {
		status.textContent = text;
		status.classList.add("is-shown");
		clearTimeout(statusTimer);
		statusTimer = setTimeout(() => status.classList.remove("is-shown"), STATUS_MS);
	}

	/**
	 * Fills the size dropdown from the shared list of sizes.
	 */
	function buildSizes() {
		for (const size of settings.RESULT_SIZES) {
			const option = document.createElement("option");
			option.value = size.value;
			option.textContent = size.label;
			sizeSelect.appendChild(option);
		}
	}

	/**
	 * Writes one setting and reports what happened.
	 *
	 * @param {object} values - The setting to change
	 */
	async function write(values) {
		flash((await settings.save(values)) ? "Saved" : "Could not save");
	}

	/**
	 * Loads the stored settings into the controls.
	 */
	async function load() {
		const current = await settings.read();
		toggle.checked = Boolean(current.showUserFilterButton);

		// A size stored by an older build may no longer be offered. Falling
		// back to the default keeps the dropdown from showing an empty
		// selection that would then be written back on the next change.
		const stored = String(current.resultSize);
		const offered = settings.RESULT_SIZES.some((size) => size.value === stored);
		sizeSelect.value = offered ? stored : settings.DEFAULTS.resultSize;
	}

	/*
	 * Search.
	 *
	 * The index is read out of the page rather than written down here, so a
	 * setting added to options.html is searchable the moment it is added:
	 * its heading, its description, its group name and the labels of any
	 * dropdown it carries all go into one string per setting. Nothing below
	 * knows what a setting is called or how many there are.
	 */

	/**
	 * Reads the groups and their settings out of the page.
	 *
	 * @returns {Array<object>} One entry per group, each with its settings
	 */
	function buildIndex() {
		return Array.from(document.querySelectorAll(".group")).map((group) => {
			const title = group.querySelector(".group-title");
			const name = title ? title.textContent : "";
			return {
				element: group,
				settings: Array.from(group.querySelectorAll(".setting")).map((element) => ({
					element,
					// The group name is folded in so that searching for a
					// TRIRIGA page finds everything filed under it, and
					// `textContent` carries the dropdown's option labels
					// too, so a size can be searched for by number.
					text: `${name} ${element.textContent}`.toLowerCase().replace(/\s+/g, " "),
				})),
			};
		});
	}

	const index = [];
	let total = 0;

	/**
	 * Shows only the settings matching the search box, hiding any group left
	 * with nothing in it.
	 */
	function applyFilter() {
		const term = search.value.trim().toLowerCase();
		const searching = term !== "";
		let matches = 0;

		for (const group of index) {
			let shown = 0;
			for (const setting of group.settings) {
				const hit = !searching || setting.text.includes(term);
				setting.element.classList.toggle("is-filtered", !hit);
				if (hit) shown += 1;
			}
			group.element.classList.toggle("is-filtered", shown === 0);
			matches += shown;
		}

		const nothing = searching && matches === 0;
		searchClear.hidden = !searching;
		empty.hidden = !nothing;
		footnote.hidden = nothing;
		emptyTerm.textContent = `“${search.value.trim()}”`;
		count.textContent = searching
			? `${matches} of ${total} ${total === 1 ? "setting" : "settings"}`
			: "";
	}

	/**
	 * Empties the search box and puts every setting back.
	 */
	function clearSearch() {
		search.value = "";
		applyFilter();
		search.focus();
	}

	try {
		version.textContent = `v${chrome.runtime.getManifest().version}`;
	} catch (err) {
		version.textContent = "";
	}

	buildSizes();

	// After `buildSizes`, so the option labels are in the page and therefore
	// in the index.
	index.push(...buildIndex());
	total = index.reduce((sum, group) => sum + group.settings.length, 0);

	toggle.addEventListener("change", () => {
		write({ showUserFilterButton: toggle.checked });
	});

	sizeSelect.addEventListener("change", () => {
		write({ resultSize: sizeSelect.value });
	});

	search.addEventListener("input", applyFilter);
	search.addEventListener("keydown", (event) => {
		if (event.key === "Escape") clearSearch();
	});
	searchClear.addEventListener("click", clearSearch);
	emptyClear.addEventListener("click", clearSearch);

	// `/` jumps to the search box, as it does on most pages that have one,
	// unless the caret is already in a control.
	document.addEventListener("keydown", (event) => {
		if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
		const inControl = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || "");
		if (inControl) return;
		event.preventDefault();
		search.focus();
	});

	applyFilter();
	load();
})();
