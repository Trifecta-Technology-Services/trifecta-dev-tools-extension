// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// What the settings page asks the browser for when a site is added, run with
// `node test/add-site.js`.
//
// `originPattern` in `options.js` decides which origin is requested, and so
// what the extension can reach. Chrome is asked for the origin as typed, port
// included. Firefox is asked for the host alone, because a Firefox pattern
// with a port is granted and then matches nothing (`PORTLESS_SITES` in
// `settings.js`). Get that backwards and Chrome is granted every port on the
// host, or Firefox a grant that reaches nothing, and every other test stays
// green: they write the `sites` list themselves. This types an address into a
// stub settings page in each browser's world, presses Add, and checks what
// reached `chrome.permissions.request`.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const root = path.join(__dirname, "..");
const TYPED = "https://tririga.example.com:9443/html/en/default/";

/**
 * A stand-in for any element the settings page reaches for, keeping the
 * listeners it is given so a test can press it.
 *
 * @returns {object} Enough of an element to be filled in and listened to
 */
function element() {
	const listeners = {};
	return {
		value: "",
		textContent: "",
		hidden: false,
		checked: false,
		style: {},
		classList: { add() {}, remove() {}, toggle() {} },
		addEventListener: (type, listener) => {
			listeners[type] = listener;
		},
		appendChild() {},
		append() {},
		focus() {},
		listeners,
	};
}

/**
 * Loads the settings page in one browser's world, types an address and
 * presses Add.
 *
 * @param {string} own - The extension's base URL, which is what tells the
 *   code which browser it is in
 * @param {string} typed - What goes in the address box
 * @returns {Promise<string[]>} Every origin `permissions.request` was asked for
 */
async function add(own, typed) {
	const elements = {};
	const requested = [];
	const context = {
		console: { log() {}, warn() {}, error() {} },
		// The page's own timers only clear its status line; none is needed here.
		setTimeout: () => 0,
		clearTimeout() {},
		URL,
		Promise,
		document: {
			getElementById: (id) => (elements[id] = elements[id] || element()),
			querySelectorAll: () => [],
			createElement: () => element(),
			addEventListener() {},
		},
		chrome: {
			runtime: {
				getManifest: () => ({ version: "0.0.0" }),
				getURL: (suffix) => `${own}${suffix}`,
			},
			storage: { sync: { get: async (defaults) => ({ ...defaults }), set: async () => {} } },
			permissions: {
				getAll: async () => ({ origins: [] }),
				contains: async () => false,
				// Refused, so the page stops there and stores nothing.
				request: async ({ origins }) => {
					requested.push(...origins);
					return false;
				},
			},
		},
	};
	context.globalThis = context;
	vm.createContext(context);
	for (const file of ["settings.js", "options.js"]) {
		vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
	}

	elements.host.value = typed;
	elements["host-add"].listeners.click();
	await new Promise((resolve) => setImmediate(resolve));
	return requested;
}

(async () => {
	assert.deepStrictEqual(
		await add("chrome-extension://abcdefghijklmnopabcdefghijklmnop/", TYPED),
		["https://tririga.example.com:9443/*"],
		"Chrome is asked for the origin as typed, port included",
	);
	assert.deepStrictEqual(
		await add("moz-extension://0e8b2e57-8bd1-4b2d-8eeb-a5a2991c8712/", TYPED),
		["https://tririga.example.com/*"],
		"Firefox is asked for the host alone, which it matches on every port",
	);

	console.log("ok: Add asks Chrome for the typed origin and Firefox for its host");
})();
