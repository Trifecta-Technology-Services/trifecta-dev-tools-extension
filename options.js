// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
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

	const hostInput = document.getElementById("host");
	const hostAddButton = document.getElementById("host-add");
	const hostList = document.getElementById("host-list");
	const hostsEmpty = document.getElementById("hosts-empty");
	const hostsBroad = document.getElementById("hosts-broad");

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
	 * TRIRIGA sites.
	 *
	 * The extension declares no host permissions, only optional ones, so it
	 * reaches nothing until a site is added here. What Chrome has granted is
	 * the whole record: there is no stored list beside it to fall out of step,
	 * and `background.js` registers the content scripts against the same
	 * grants.
	 */

	/**
	 * Turns what was typed into a match pattern for one origin.
	 *
	 * Takes a bare host, a full address or a deep link, and keeps the host and
	 * port, because a TRIRIGA environment often sits on a port. A bare host is
	 * read as https. Firefox cannot grant a port, so there the host is kept
	 * alone and the grant covers every port on it (`PORTLESS_SITES`).
	 *
	 * https only. The manifest's optional permission is the https wildcard, so
	 * Chrome would refuse an `http:` origin anyway, and a TRIRIGA session is
	 * not worth carrying over plain http. A wildcard host is refused outright:
	 * a bare asterisk would ask for every site at once.
	 *
	 * @param {string} value - What is in the box
	 * @returns {{pattern: string, problem: string}} One of the two is set
	 */
	function originPattern(value) {
		const typed = value.trim();
		if (typed === "") return { pattern: "", problem: "Enter a TRIRIGA address" };

		let address;
		try {
			address = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
		} catch (err) {
			return { pattern: "", problem: "That is not an address" };
		}

		if (address.protocol !== "https:") {
			return { pattern: "", problem: "Only https addresses can be added" };
		}
		if (address.hostname === "" || address.hostname.includes("*")) {
			return { pattern: "", problem: "Name one environment, not a wildcard" };
		}
		const host = settings.PORTLESS_SITES ? address.hostname : address.host;
		return { pattern: `https://${host}/*`, problem: "" };
	}

	/**
	 * Lists the TRIRIGA sites that have been added, and says of each whether
	 * Chrome is still allowing it.
	 *
	 * The list is the extension's own, not Chrome's grants. The two answer
	 * different questions: the grants say what may be touched, this says which
	 * of it is TRIRIGA. Reading the grants instead made "every site" mean
	 * "every site is TRIRIGA", which put the content scripts on every page.
	 */
	async function renderHosts() {
		let sites = [];
		let broad = [];
		try {
			({ sites } = await settings.read());
			const granted = await chrome.permissions.getAll();
			broad = (granted.origins || []).filter((origin) =>
				settings.EVERY_SITE.includes(origin)
			);
		} catch (err) {
			console.error("Trifecta Developer Tools: could not read the sites", err);
		}

		hostList.textContent = "";
		for (const site of sites) {
			// Asked rather than looked up in the granted list, because a broad
			// grant covers a site without naming it.
			let allowed = false;
			try {
				allowed = await chrome.permissions.contains({ origins: [site] });
			} catch (err) {
				allowed = false;
			}

			const row = document.createElement("li");

			const label = document.createElement("span");
			label.className = "origin";
			// textContent, never innerHTML: this string was typed into the box.
			label.textContent = site;

			const actions = document.createElement("span");
			actions.className = "host-actions";

			if (!allowed) {
				const warning = document.createElement("span");
				warning.className = "muted host-warn";
				warning.textContent = "Not allowed in this browser";
				actions.appendChild(warning);
			}

			const remove = document.createElement("button");
			remove.className = "link-button";
			remove.type = "button";
			remove.textContent = "Remove";
			remove.addEventListener("click", () => {
				removeHost(site);
			});
			actions.appendChild(remove);

			row.append(label, actions);
			hostList.appendChild(row);
		}

		hostsEmpty.hidden = sites.length > 0;
		hostsBroad.hidden = broad.length === 0;
	}

	/**
	 * Asks Chrome for one site, from the gesture that called this.
	 *
	 * `chrome.permissions.request` has to be reached from the click or key
	 * press itself: Chrome refuses the prompt once anything has been awaited.
	 * That is why the pattern is worked out first and this is not an async
	 * function.
	 */
	function addHost() {
		const { pattern, problem } = originPattern(hostInput.value);
		if (problem !== "") {
			flash(problem);
			return;
		}

		chrome.permissions
			.request({ origins: [pattern] })
			.then(async (granted) => {
				if (!granted) {
					flash("Not allowed");
					return;
				}
				// Saved as well as granted: the grant alone cannot say which
				// allowed site is a TRIRIGA one, and `background.js` registers
				// the content scripts from this list.
				const { sites } = await settings.read();
				if (!sites.includes(pattern)) {
					await settings.save({ sites: [...sites, pattern].sort() });
				}
				hostInput.value = "";
				const kept = await dropEverySiteGrant(pattern);
				await renderHosts();
				flash(kept ? "Added" : "Added. Allow it once more to finish.");
			})
			.catch((err) => {
				console.error("Trifecta Developer Tools: could not add the site", err);
				flash("Could not add the site");
			});
	}

	/**
	 * Takes away a leftover grant of every site, now that a named one stands in
	 * its place. The first site added is what clears it.
	 *
	 * Chrome holds granted patterns as a set, so removing the wide one should
	 * leave the narrow one standing. That is checked rather than assumed: if
	 * the narrow grant went with it, the caller says so, and asking again now
	 * prompts properly, because there is no wide grant left to cover it.
	 *
	 * @param {string} site - The site just added
	 * @returns {Promise<boolean>} False when that site lost its access
	 */
	async function dropEverySiteGrant(site) {
		let broad = [];
		try {
			const granted = await chrome.permissions.getAll();
			broad = (granted.origins || []).filter((origin) =>
				settings.EVERY_SITE.includes(origin)
			);
		} catch (err) {
			return true;
		}
		if (broad.length === 0) return true;

		try {
			await chrome.permissions.remove({ origins: broad });
		} catch (err) {
			console.warn("Trifecta Developer Tools: the wide grant could not be removed", err);
			return true;
		}

		try {
			return await chrome.permissions.contains({ origins: [site] });
		} catch (err) {
			return true;
		}
	}

	/**
	 * Drops one site from the list and gives its access back.
	 *
	 * The list is written first, so the content scripts stop at that site even
	 * if the grant will not come off: Chrome refuses to remove an origin that
	 * a broader grant covers, and that grant is the developer's to narrow.
	 *
	 * @param {string} site - The pattern as it was added
	 */
	async function removeHost(site) {
		const { sites } = await settings.read();
		await settings.save({ sites: sites.filter((one) => one !== site) });

		try {
			await chrome.permissions.remove({ origins: [site] });
		} catch (err) {
			console.warn("Trifecta Developer Tools: the grant could not be removed", err);
		}

		flash("Removed");
		await renderHosts();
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

	hostAddButton.addEventListener("click", addHost);
	hostInput.addEventListener("keydown", (event) => {
		if (event.key !== "Enter") return;
		event.preventDefault();
		addHost();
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
	renderHosts();
})();
