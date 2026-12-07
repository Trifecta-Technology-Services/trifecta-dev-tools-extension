// Copyright 2025 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// background.js (service worker)
// MV3 service worker entry. Uses module syntax if needed.

// Shared defaults, the site list and the "every site" patterns. An IIFE
// setting a global rather than a module export, because the content scripts
// load the same file and cannot be modules.
import "./settings.js";

// "Stay signed in". Imported rather than inlined because the popup loads the
// same file as a plain script, which is what keeps the storage key the two of
// them share in one place. The import is evaluated before this module's body,
// so the global it defines is there by the time `install` is called below.
import "./keepAlive.js";

// Registered here, at the top level, because MV3 stops this worker whenever it
// goes idle and requires every listener to be put back synchronously on each
// start.
triChromeToolsKeepAlive.install();

/**
 * The content scripts, registered at run time rather than declared in the
 * manifest.
 *
 * A manifest `content_scripts` entry has to name its hosts up front, and its
 * matches must be covered by `host_permissions`, which would mean asking for
 * every site at install. These are registered instead against whatever
 * origins the user has allowed on the settings page, so the extension starts
 * with access to nothing and gains one TRIRIGA environment at a time.
 */
const CONTENT_SCRIPTS_ID = "tririga-pages";



const CONTENT_SCRIPTS = Object.freeze({
	id: CONTENT_SCRIPTS_ID,
	js: ["settings.js", "content.js", "resultSize.js"],
	css: ["content.css"],
	runAt: "document_idle",
	allFrames: true,
	// Survives the worker being stopped, so the scripts keep running without
	// waiting for this file to be evaluated again.
	persistAcrossSessions: true
});

/**
 * Makes the registration match the origins the user has allowed.
 *
 * Reads the grants rather than a stored list, so there is one source of truth
 * and no way for the two to drift: a permission revoked from Chrome's own
 * extensions page takes its content scripts with it. Safe to call repeatedly.
 *
 * @returns {Promise<void>}
 */
async function syncContentScripts() {
	try {
		// The sites the developer named, kept to those Chrome still allows.
		// `permissions.contains` is asked rather than the granted list being
		// searched, because a broad grant covers a named site without listing
		// it.
		const { sites } = await triChromeToolsSettings.read();
		const matches = [];
		for (const site of sites) {
			if (triChromeToolsSettings.EVERY_SITE.includes(site)) continue;
			try {
				if (await chrome.permissions.contains({ origins: [site] })) matches.push(site);
			} catch (error) {
				// An unreadable pattern is left out rather than guessed at.
			}
		}

		const existing = await chrome.scripting.getRegisteredContentScripts({
			ids: [CONTENT_SCRIPTS_ID]
		});

		if (matches.length === 0) {
			if (existing.length > 0) {
				await chrome.scripting.unregisterContentScripts({ ids: [CONTENT_SCRIPTS_ID] });
			}
			console.log("Trifecta Developer Tools: no TRIRIGA sites, content scripts unregistered");
			return;
		}

		const script = { ...CONTENT_SCRIPTS, matches };
		if (existing.length > 0) {
			await chrome.scripting.updateContentScripts([script]);
		} else {
			await chrome.scripting.registerContentScripts([script]);
		}
		console.log(`Trifecta Developer Tools: content scripts registered for ${matches.join(", ")}`);
	} catch (error) {
		console.error("Trifecta Developer Tools: could not register the content scripts", error);
	}
}

// MV3 stops this worker when it goes idle, so every listener goes on
// synchronously here. `onStartup` covers a new browser session, `onInstalled`
// an install or update, and the permission events a site being added or
// removed, whether on the settings page or from Chrome's own extensions page.
chrome.runtime.onInstalled.addListener(() => {
	syncContentScripts();
});
chrome.runtime.onStartup.addListener(() => {
	syncContentScripts();
});
chrome.permissions.onAdded.addListener(() => {
	syncContentScripts();
});
chrome.permissions.onRemoved.addListener(() => {
	syncContentScripts();
});

// Puts the red mark back after a navigation.
//
// `chrome.action.setIcon({ tabId })` sets the mark for one tab, and Chrome
// drops every value set that way as soon as the tab's top-level document
// navigates. So a reload, a sign in, or any link out of the page left a
// purple mark on an environment still in a mode TRIRIGA says never to leave
// it in — the one case the mark exists for.
//
// Nothing is read from the environment here: the panel's own verdict is kept
// for the session, one key per origin, and this only paints it again. A tab
// the extension has no grant on reports no `url`, and an origin the panel has
// never judged is not in the store, so both fall through and keep the mark
// Chrome has already put back.
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
	if (change.status !== "complete" || !tab || !tab.url) return;

	let origin;
	try {
		origin = new URL(tab.url).origin;
	} catch (error) {
		return;
	}

	triChromeToolsSettings
		.readDanger(origin)
		.then((danger) => {
			if (!danger) return null;
			return chrome.action.setIcon({ tabId, path: triChromeToolsSettings.mark(true) });
		})
		.catch((error) => {
			// The tab has gone, most likely. The panel paints the mark again
			// the next time it is opened on this environment.
			console.debug("Trifecta Developer Tools: could not restore the mark", error);
		});
});
chrome.storage.onChanged.addListener((changes, area) => {
	if (area === "sync" && changes.sites) syncContentScripts();
});

/** Message action sent by content.js when the button is clicked. */
const ACTION_COPY_COLUMNS = "copyColumnsToUserFilters";


/**
 * Everything about the TRIRIGA Report Manager markup lives here so the page
 * specific selectors can be adjusted in one place. Passed to the injected
 * function as an argument, because an injected function cannot close over
 * anything in this file.
 */
const REPORT_BUILDER = {
	// Frame in the TRIRIGA shell that holds the report template frameset.
	framesetSelector: "#frameMain",
	// Frame inside the frameset that loads the body of the selected tab.
	contentFrameSelector: "#contentFrame",
	// Field list checkboxes, identical on the Columns and Filters tabs.
	fieldSelector: "input[type='checkbox']",
	// Report Manager tab strip.
	columnsTabId: "mainTabPanel__tabId_2",
	filtersTabId: "mainTabPanel__tabId_3",
	// How long to wait for a tab to load before giving up.
	timeoutMs: 10000,
	// How long to wait for the content frame to start navigating after a tab
	// click. If it never does, the tab was already open and the document that
	// is on screen is the one we want.
	navigationStartMs: 2000,
	// Poll interval used while waiting for frames and page globals.
	pollMs: 50
};

/**
 * Copies the Report Manager's display fields into its user filters.
 *
 * This runs in the page's main world (`world: "MAIN"`), which is what gives it
 * access to TRIRIGA's own `fieldListItemClickEventHandler` and
 * `runtimeFiltersWidget`. That access is the only reason the previous version
 * of this extension needed the `debugger` permission.
 *
 * It must be completely self contained: `chrome.scripting` serialises the
 * function, so it cannot reference anything declared outside of it.
 *
 * @param {object} config - A copy of `REPORT_BUILDER`
 * @returns {Promise<object>} Result object, never a rejection
 */
async function copyColumnsToUserFilters(config) {
	const {
		framesetSelector,
		contentFrameSelector,
		fieldSelector,
		columnsTabId,
		filtersTabId,
		timeoutMs,
		navigationStartMs,
		pollMs
	} = config;

	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

	/**
	 * Document of a frame element, or null when it is cross origin or detached.
	 *
	 * @param {Element|null} frame - A `frame` or `iframe` element
	 * @returns {Document|null}
	 */
	function documentOf(frame) {
		try {
			return frame ? frame.contentDocument : null;
		} catch {
			return null;
		}
	}

	/**
	 * Locates the document that owns the Report Manager tab strip and content
	 * frame by walking the same origin frame tree, starting with this document.
	 *
	 * The previous version hard coded the path `top -> #frameMain`, which only
	 * worked when it was injected into the top frame. Searching instead means
	 * this works whichever frame it is injected into.
	 *
	 * @returns {Document|null}
	 */
	function findFramesetDocument() {
		const isFramesetDocument = (doc) => {
			try {
				return (
					!!doc &&
					!!doc.querySelector(contentFrameSelector) &&
					!!(doc.getElementById(columnsTabId) || doc.getElementById(filtersTabId))
				);
			} catch {
				return false;
			}
		};

		// Check this document and the classic `#frameMain` first, then fall back
		// to a breadth first walk of the whole frame tree from the top window.
		const queue = [document, documentOf(document.querySelector(framesetSelector))];
		try {
			queue.push(top.document);
		} catch {
			// Cross origin top window: nothing to search from there.
		}

		const seen = new Set();
		while (queue.length > 0) {
			const doc = queue.shift();
			if (!doc || seen.has(doc)) continue;
			seen.add(doc);
			if (isFramesetDocument(doc)) return doc;
			try {
				for (const frame of doc.querySelectorAll("iframe, frame")) {
					const child = documentOf(frame);
					if (child && !seen.has(child)) queue.push(child);
				}
			} catch {
				// Unreadable document: skip its children.
			}
		}
		return null;
	}

	/**
	 * Polls `predicate` until it returns something truthy.
	 *
	 * Replaces the frame `load` listener and the implicit page globals
	 * (`shouldGetFields`, `displayFields`) the previous version used to thread
	 * state between two invocations of a callback.
	 *
	 * @param {function} predicate - Condition to wait for
	 * @param {number} timeout - Milliseconds to wait before throwing
	 * @param {string} label - Description used in the timeout message
	 * @returns {Promise<*>} The predicate's truthy value
	 */
	async function waitFor(predicate, timeout, label) {
		const deadline = Date.now() + timeout;
		for (;;) {
			let value = false;
			try {
				value = predicate();
			} catch {
				value = false;
			}
			if (value) return value;
			if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
			await sleep(pollMs);
		}
	}

	/**
	 * Dispatches the mousedown that TRIRIGA's tab strip listens for, using the
	 * event constructor and view of the element's own document.
	 *
	 * @param {Element} element - Tab element to click
	 */
	function dispatchMouseDown(element) {
		const view = element.ownerDocument.defaultView || window;
		element.dispatchEvent(
			new view.MouseEvent("mousedown", { bubbles: true, cancelable: true, view })
		);
	}

	const framesetDocument = findFramesetDocument();
	if (!framesetDocument) {
		return { ok: false, error: "Could not find the TRIRIGA Report Manager frames" };
	}

	const contentFrame = () => framesetDocument.querySelector(contentFrameSelector);

	/**
	 * Current document of the content frame, once it has settled and rendered
	 * its field list.
	 *
	 * @returns {Document|null}
	 */
	function settledContentDocument() {
		const doc = documentOf(contentFrame());
		if (!doc || doc.readyState === "loading") return null;
		return doc.querySelector(fieldSelector) ? doc : null;
	}

	/**
	 * Selects a Report Manager tab and waits for the content frame to finish
	 * loading it.
	 *
	 * @param {string} tabId - Element id of the tab
	 * @param {string} label - Human readable tab name, used in messages
	 * @returns {Promise<Window>} The content frame's window
	 */
	async function openTab(tabId, label) {
		const tab = framesetDocument.getElementById(tabId);
		if (!tab) throw new Error(`Could not find the ${label} tab (#${tabId})`);

		const previous = documentOf(contentFrame());
		dispatchMouseDown(tab);

		try {
			await waitFor(
				() => documentOf(contentFrame()) !== previous,
				navigationStartMs,
				`the ${label} tab to open`
			);
		} catch {
			// The frame never navigated, so the tab was already open.
		}

		await waitFor(() => settledContentDocument(), timeoutMs, `the ${label} tab to load`);

		const frame = contentFrame();
		const win = frame ? frame.contentWindow : null;
		if (!win) throw new Error(`Could not read the ${label} tab`);
		return win;
	}

	/**
	 * Records the checked display fields on the Columns tab.
	 *
	 * The previous version kept the checkbox elements themselves, which belong
	 * to a document that is destroyed when the content frame navigates to the
	 * Filters tab. Identifiers are kept instead and re-resolved against the
	 * Filters tab's own document.
	 *
	 * @param {Window} win - Columns tab window
	 * @returns {Array<object>} Field descriptors
	 */
	function readCheckedFields(win) {
		return Array.from(win.document.querySelectorAll(`${fieldSelector}:checked`))
			.map((input) => ({
				id: input.id || "",
				name: input.name || "",
				value: input.value || ""
			}))
			.filter((field) => field.id || field.name || field.value);
	}

	/**
	 * Finds the checkbox for a recorded field in another document.
	 *
	 * @param {Document} doc - Document to search
	 * @param {object} field - Descriptor from `readCheckedFields`
	 * @returns {Element|null}
	 */
	function resolveField(doc, field) {
		if (field.id) {
			const byId = doc.getElementById(field.id);
			if (byId) return byId;
		}
		const inputs = Array.from(doc.querySelectorAll(fieldSelector));
		return (
			inputs.find(
				(input) =>
					field.name &&
					input.name === field.name &&
					(!field.value || input.value === field.value)
			) ||
			inputs.find((input) => field.value && input.value === field.value) ||
			null
		);
	}

	/**
	 * Replaces the user filters on the Filters tab with the recorded fields.
	 *
	 * @param {Window} win - Filters tab window
	 * @param {Array<object>} fields - Descriptors from `readCheckedFields`
	 * @returns {object} Which fields were applied and which were not found
	 */
	function applyUserFilters(win, fields) {
		const handler = win.fieldListItemClickEventHandler;
		const widget = win.runtimeFiltersWidget;

		const resolved = fields.map((field) => ({
			field,
			input: resolveField(win.document, field)
		}));
		const applied = [];
		const missing = resolved
			.filter((entry) => !entry.input)
			.map((entry) => entry.field.id || entry.field.name || entry.field.value);

		for (const { input } of resolved) {
			if (!input) continue;
			// Clear the display fields from the user filters.
			// Set them to false TWICE (because TRIRIGA!)
			input.checked = false;
			handler.call(win, widget, input);
			handler.call(win, widget, input);
		}
		for (const { field, input } of resolved) {
			if (!input) continue;
			// Add the display fields to the user filters.
			input.checked = true;
			handler.call(win, widget, input);
			applied.push(field.id || field.name || field.value);
		}

		return { applied, missing };
	}

	try {
		const columnsWindow = await openTab(columnsTabId, "Columns");
		const fields = readCheckedFields(columnsWindow);
		if (fields.length === 0) {
			return { ok: false, error: "No display fields are selected on the Columns tab" };
		}

		const filtersWindow = await openTab(filtersTabId, "Filters");
		await waitFor(
			() =>
				typeof filtersWindow.fieldListItemClickEventHandler === "function" &&
				!!filtersWindow.runtimeFiltersWidget,
			timeoutMs,
			"the query builder's user filter widget"
		);

		const { applied, missing } = applyUserFilters(filtersWindow, fields);
		return { ok: true, copied: applied.length, missing };
	} catch (error) {
		return { ok: false, error: String((error && error.message) || error) };
	}
}

/**
 * Runs `copyColumnsToUserFilters` in the main world of the frame that asked
 * for it.
 *
 * `documentIds` is preferred over `frameIds` so that a frame which navigated
 * away since sending the message produces an error instead of running against
 * the wrong document.
 *
 * @param {object} sender - Sender from `chrome.runtime.onMessage`
 * @returns {Promise<object>} Result object from the injected function
 */
async function runCopyColumnsToUserFilters(sender) {
	const tabId = sender.tab && sender.tab.id;
	if (typeof tabId !== "number") {
		return { ok: false, error: "No tab to run in" };
	}

	const target = { tabId };
	if (sender.documentId) {
		target.documentIds = [sender.documentId];
	} else if (typeof sender.frameId === "number") {
		target.frameIds = [sender.frameId];
	}

	const results = await chrome.scripting.executeScript({
		target,
		world: "MAIN",
		func: copyColumnsToUserFilters,
		args: [REPORT_BUILDER]
	});

	const result = results && results[0] && results[0].result;
	return result || { ok: false, error: "The report builder frame did not respond" };
}

/**
 * Listens for messages from the content script.
 * Messages are sent when the `Columns to User Filters` button is clicked.
 *
 * @param {object} message - The message object sent from the content script
 * @param {object} sender - The sender of the message
 * @param {function} sendResponse - Callback function
 * @returns {boolean|undefined} True when responding asynchronously
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	if (!message || message.action !== ACTION_COPY_COLUMNS) return;

	runCopyColumnsToUserFilters(sender)
		.then(sendResponse)
		.catch((error) => {
			console.error("Trifecta Developer Tools: injection failed", error);
			sendResponse({ ok: false, error: String((error && error.message) || error) });
		});

	// Indicate async response
	return true;
});
