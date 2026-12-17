// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// settings.js

// Shared defaults and storage helpers for Trifecta Developer Tools.
//
// Loaded as a plain script in three places: by the content scripts through
// the manifest, and by popup.html and options.html through a <script> tag.
// It defines one global rather than exporting, because content scripts
// cannot be ES modules.
(() => {
	// Every setting the extension has, with the value used when storage is
	// empty or unreadable. `chrome.storage.sync.get` is handed this object
	// directly, so a key added here is returned with its default whether or
	// not the user has ever opened the settings page.
	const DEFAULTS = Object.freeze({
		// Whether content.js adds `Columns to User Filters` to the Report
		// Builder toolbar.
		showUserFilterButton: true,
		// How many rows resultSize.js asks TRIRIGA list pages for, as a
		// string because that is what the form field carries. OFF leaves
		// TRIRIGA's own size alone.
		resultSize: "1000",
		// The TRIRIGA environments added on the settings page, as origin
		// patterns. Chrome's grants say what the extension is *allowed* to
		// touch; this says which of those are TRIRIGA, which no grant can tell
		// us. Without it, a broad grant made from Chrome's own extensions page
		// reads as "every site is TRIRIGA".
		sites: [],
	});

	// The size that means "do not touch the page".
	const RESULT_SIZE_OFF = "0";

	// The running extension's version, logged once per frame by the content
	// scripts so the page console says which copy Chrome actually loaded.
	//
	// Read from the manifest rather than written down here. Two hand-bumped
	// date stamps stood in for this, one in `content.js` and one in
	// `resultSize.js`, and they had already drifted apart: nobody remembers
	// to bump a constant that nothing checks. The manifest is the copy Chrome
	// loaded, so a stale folder reports whatever version it holds.
	//
	// Guarded because `chrome.runtime` is not reachable everywhere this file
	// is evaluated, and a log line is not worth throwing over.
	let VERSION;
	try {
		VERSION = chrome.runtime.getManifest().version;
	} catch (err) {
		VERSION = "unknown";
	}

	// Where each environment's application path prefix is kept, one key per
	// origin.
	//
	// The prefix — `/html/en/default` on a stock English install — is what the
	// Admin Console's servlet has to be reached under, and only a page can say
	// what it is. The popup used to ask the tab's frames when opened, which
	// works on a classic page and fails on the app shell: the frames a survey
	// finds there depend on what the page is doing at that instant, and the
	// survey can hang on a frame that never answers.
	//
	// So the pages write it as they load instead, from the content script that
	// is already in every frame, and the popup reads it. `local` rather than
	// `sync`, because it describes one machine's view of an environment and
	// does not belong on the user's other computers; and written straight from
	// the content script rather than messaged to the worker, which is two more
	// things to be running at the right moment.
	//
	// It says nothing about the account, but it is not inert: it is the base
	// of a URL the popup goes on to fetch and post, so a prefix that does not
	// stay on its own origin sends those requests to whoever it names. A
	// pathname like `//elsewhere.example/html/en/default/x` is not exotic —
	// any site can put one in a link or a `window.open`, no TRIRIGA script
	// needed, and the content script runs there like anywhere else on the
	// host. `onOrigin` is what keeps that out, on the way in and on the way
	// back out again.
	//
	// A prefix that merely goes out of date is a different matter and needs
	// no guarding: the next page load overwrites it, and until then it costs
	// a write that fails and says so.
	const BASE_PREFIX = "triChromeTools.base:";

	/**
	 * A path prefix, but only if it stays on the origin it belongs to.
	 *
	 * The URL parser decides, rather than a pattern, because it is the same
	 * code that will resolve the prefix when the request goes out. It knows
	 * that `//elsewhere.example/x` leaves the origin, and it knows that
	 * `/\elsewhere.example/x` does too — a backslash is a slash to it, which
	 * is the case a "starts with one slash" test waves through.
	 *
	 * @param {string} origin - Scheme and host the prefix was found on
	 * @param {*} base - The path prefix to vet
	 * @returns {string|null} The prefix, or null if it would go elsewhere
	 */
	function onOrigin(origin, base) {
		if (typeof base !== "string" || base === "") return null;
		try {
			return new URL(base, origin).origin === origin ? base : null;
		} catch (err) {
			return null;
		}
	}

	/**
	 * Records where an environment's application lives.
	 *
	 * @param {string} origin - Scheme and host, as `location.origin` gives it
	 * @param {string} base - The path prefix, without a trailing slash
	 * @returns {Promise<void>}
	 */
	async function writeBase(origin, base) {
		if (!onOrigin(origin, base)) return;
		try {
			await chrome.storage.local.set({ [`${BASE_PREFIX}${origin}`]: base });
		} catch (err) {
			// Nothing to do: the next page load writes it again.
		}
	}

	/**
	 * Where an environment's application was last seen to live.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @returns {Promise<string|null>} The prefix, or null if none is recorded
	 */
	async function readBase(origin) {
		try {
			const held = await chrome.storage.local.get(`${BASE_PREFIX}${origin}`);
			return onOrigin(origin, held[`${BASE_PREFIX}${origin}`]);
		} catch (err) {
			return null;
		}
	}

	// Where the panel's verdict about an environment is kept, one key per
	// origin, so the worker can put the mark back.
	//
	// Chrome drops a tab's own action values whenever its top-level document
	// navigates, so the red mark the panel set is gone at the next reload or
	// sign in — which is the very window an environment left in a dangerous
	// mode sits open for. Only the panel reads a mode, and reading one costs
	// a request, so the verdict it reached is kept here and the mark is
	// painted again from it.
	//
	// `session` rather than `local`, for the same reason the mode itself is:
	// a verdict is only as good as the sign in it was read under.
	const DANGER_PREFIX = "triChromeTools.danger:";

	// The sizes `action.default_icon` lists in the manifest, so Chrome has
	// the same choice of mark whichever one is up.
	const MARK_SIZES = Object.freeze([16, 32, 48, 128]);

	/**
	 * Which mark to put on the toolbar.
	 *
	 * @param {boolean} danger - Whether to use the red one
	 * @returns {object} Paths by size, as `chrome.action.setIcon` takes them
	 */
	function mark(danger) {
		return Object.fromEntries(
			MARK_SIZES.map((size) => [size, `icons/icon${size}${danger ? "-danger" : ""}.png`]),
		);
	}

	/**
	 * Records whether an environment is in a mode worth a red mark.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @param {boolean} danger - What the panel found
	 * @returns {Promise<void>}
	 */
	async function writeDanger(origin, danger) {
		try {
			await chrome.storage.session.set({
				[`${DANGER_PREFIX}${origin}`]: danger === true,
			});
		} catch (err) {
			// Nothing to do: the mark on screen is already right, and the
			// panel writes this again the next time it is opened.
		}
	}

	/**
	 * What the panel last found about an environment.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @returns {Promise<boolean>} True only where the panel said so
	 */
	async function readDanger(origin) {
		try {
			const held = await chrome.storage.session.get(`${DANGER_PREFIX}${origin}`);
			return held[`${DANGER_PREFIX}${origin}`] === true;
		} catch (err) {
			return false;
		}
	}

	// Patterns that mean "every site". `https://*/*` is the one the manifest
	// asks for; the others are what a profile may still be carrying from the
	// build that declared `host_permissions: <all_urls>`, because Chrome keeps
	// a permission it has already granted when an update makes it optional.
	// Chrome's own extensions page can grant "On all sites" too. Content
	// scripts are never registered against any of them.
	const EVERY_SITE = Object.freeze([
		"https://*/*",
		"*://*/*",
		"<all_urls>",
		"http://*/*",
	]);

	// Whether a site is kept as its host alone, with no port.
	//
	// Firefox match patterns cannot carry a port. One that names a port is
	// accepted, granted and stored, and then matches no URL at all, so a
	// TRIRIGA on :9443 got a grant that reached nothing (Mozilla bugs 1362809
	// and 1468162). One that names none matches every port on the host. So in
	// Firefox a site is asked for, stored and matched by its host, and the
	// grant covers every port there; Chrome keeps the port, as it always has.
	//
	// Told apart by the scheme of the extension's own pages rather than by
	// which globals exist. Guarded for the same reason as `VERSION`.
	let PORTLESS_SITES;
	try {
		PORTLESS_SITES = chrome.runtime.getURL("").startsWith("moz-extension:");
	} catch (err) {
		PORTLESS_SITES = false;
	}

	// Sizes offered on the settings page. TRIRIGA's own dropdown lists 10,
	// 20, 50 and 100, but the server honours whatever number is posted, so
	// this is not limited to those four.
	const RESULT_SIZES = Object.freeze([
		{ value: RESULT_SIZE_OFF, label: "Leave TRIRIGA's default" },
		{ value: "50", label: "50 rows" },
		{ value: "100", label: "100 rows" },
		{ value: "250", label: "250 rows" },
		{ value: "500", label: "500 rows" },
		{ value: "1000", label: "1000 rows" },
		{ value: "2500", label: "2500 rows" },
	]);

	/**
	 * Reads every setting, falling back to the defaults.
	 *
	 * Never rejects: a frame that cannot reach storage gets the defaults, so
	 * callers do not each need their own guard. That matters for the content
	 * scripts, which run in every frame of every matched page.
	 *
	 * @returns {Promise<object>} One value per key in `DEFAULTS`
	 */
	async function read() {
		try {
			return await chrome.storage.sync.get(DEFAULTS);
		} catch (err) {
			console.warn("Trifecta Developer Tools: could not read settings, using defaults", err);
			return { ...DEFAULTS };
		}
	}

	/**
	 * Whether a URL sits on one of the TRIRIGA sites that were added.
	 *
	 * The `sites` setting is the only record of which origins are TRIRIGA.
	 * Chrome's grants cannot answer it: a grant of every site — from its own
	 * extensions page, or kept from the build that declared `<all_urls>` —
	 * would make every tab a TRIRIGA one, which is how the content scripts
	 * once came to run on every page the developer visited.
	 *
	 * Lives here rather than beside one caller because two of them need the
	 * same answer: the popup before it reads or writes an environment, and
	 * `keepAlive` before it injects. `syncContentScripts` is not one of them —
	 * it is asking which granted origins to register against rather than
	 * whether one URL is TRIRIGA, so it keeps its own loop and its own
	 * `EVERY_SITE` skip, which this mirrors.
	 *
	 * Fails closed. An unreadable settings area falls back to the defaults,
	 * where `sites` is empty, so every URL is refused rather than waved
	 * through on a storage error.
	 *
	 * @param {string} url - The URL to test, not a bare origin: every pattern
	 *   ends in `/*`, so pass `${origin}/` to ask about an origin itself
	 * @returns {Promise<boolean>} True when a pattern matches
	 */
	async function onSite(url) {
		let patterns;
		try {
			({ sites: patterns } = await read());
		} catch (err) {
			return false;
		}

		return patterns.some((pattern) => {
			if (EVERY_SITE.includes(pattern)) return false;
			const parts = pattern.match(/^(\*|https?|file|ftp):\/\/([^/]+)(\/.*)$/);
			if (!parts) return false;
			const [, scheme, hostPattern, pathPattern] = parts;
			// `*` is escaped along with the rest and put back as `.*` below;
			// leaving it out here would compile the `/*` that ends every match
			// pattern as "zero or more slashes", which matches the host root
			// and nothing under it.
			const escape = (text) => text.replace(/[.+?^${}()|[\]\\*]/g, "\\$&");
			const host =
				hostPattern === "*"
					? "[^/]+"
					: hostPattern.startsWith("*.")
						? `(?:[^/]+\\.)?${escape(hostPattern.slice(2))}`
						: escape(hostPattern);
			// Firefox sites never carry a port, and Firefox matches them on
			// every port, so the site list does too.
			const port = PORTLESS_SITES ? "(?::\\d+)?" : "";
			const source =
				`^${scheme === "*" ? "https?" : scheme}://${host}${port}` +
				`${escape(pathPattern).replace(/\\\*/g, ".*")}$`;
			try {
				return new RegExp(source).test(url);
			} catch (err) {
				return false;
			}
		});
	}

	/**
	 * Writes the given settings, leaving any key not named alone.
	 *
	 * @param {object} values - The settings to change
	 * @returns {Promise<boolean>} True when the write landed
	 */
	async function save(values) {
		try {
			await chrome.storage.sync.set(values);
			return true;
		} catch (err) {
			console.error("Trifecta Developer Tools: could not save settings", err);
			return false;
		}
	}

	/**
	 * Looks up the label the settings page shows for a stored size.
	 *
	 * @param {string} value - A stored `resultSize`
	 * @returns {string} Its label, or the raw value if it is not offered
	 */
	function resultSizeLabel(value) {
		const size = RESULT_SIZES.find((item) => item.value === String(value));
		return size ? size.label : String(value);
	}

	globalThis.triChromeToolsSettings = {
		writeBase,
		readBase,
		onOrigin,
		mark,
		writeDanger,
		readDanger,
		DEFAULTS,
		VERSION,
		RESULT_SIZES,
		RESULT_SIZE_OFF,
		EVERY_SITE,
		PORTLESS_SITES,
		read,
		onSite,
		save,
		resultSizeLabel,
	};
})();
