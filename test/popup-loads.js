// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// A load-time check for the popup, run with `node test/popup-loads.js`.
//
// The panel builds its four cards from element id prefixes — `wf-control`,
// `imso-apply`, and so on — so a card whose markup is missing or misspelt
// fails silently in Chrome: `getElementById` hands back null, and the card
// simply never appears. Nothing throws, and nothing says why.
//
// This catches that on the command line instead, by evaluating the popup's
// scripts against a stub document whose ids are read out of `popup.html`.
// It is not a test of behaviour. It answers one question: would this load?
//
// The toolbar mark's own files are checked the same way and for the same
// reason: `chrome.action.setIcon` fails quietly, so a size that is missing or
// misnamed leaves whatever mark was there before.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const present = new Set(
	[...read("popup.html").matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]),
);

// Cards that have nothing to warn about carry no warning box, and `makeCard`
// expects that. Anything else missing is a fault.
const OPTIONAL = new Set(["threads-warn", "perUser-warn"]);

const missing = [];

/**
 * A stand-in for whatever the scripts ask the document for.
 *
 * @param {string} id - What it was asked for, for the error message
 * @returns {object} Enough of an element to be built and listened to
 */
const element = (id) => ({
	id,
	hidden: false,
	disabled: false,
	value: "",
	textContent: "",
	className: "",
	title: "",
	type: "",
	style: {},
	classList: { add() {}, remove() {} },
	addEventListener() {},
	appendChild() {},
	append() {},
	querySelector: () => null,
});

const context = {
	console,
	setTimeout,
	clearTimeout,
	URL,
	Date,
	Promise,
	window: { close() {} },
	document: {
		body: { style: {}, scrollHeight: 100 },
		getElementById(id) {
			if (present.has(id)) return element(id);
			if (!OPTIONAL.has(id)) missing.push(id);
			return null;
		},
		querySelectorAll: () => [],
		createElement: (tag) => element(tag),
	},
	chrome: {
		runtime: { getManifest: () => ({ version: "0.0.0" }), openOptionsPage() {} },
		storage: { session: { onChanged: { addListener() {} } } },
		action: { setIcon: async () => {} },
		tabs: { query: async () => [] },
	},
};
context.globalThis = context;
vm.createContext(context);

// In the order `popup.html` loads them: the popup leans on the three before
// it, so a missing export shows up here too.
for (const file of ["settings.js", "keepAlive.js", "adminConsole.js", "popup.js"]) {
	vm.runInContext(read(file), context, { filename: file });
}

if (missing.length) {
	console.error("popup.js wants ids that popup.html does not have:", [
		...new Set(missing),
	]);
	process.exit(1);
}

const marks = [false, true].flatMap((danger) =>
	Object.values(context.triChromeToolsSettings.mark(danger)),
);
const absent = marks.filter((file) => !fs.existsSync(path.join(root, file)));

if (absent.length) {
	console.error("the toolbar mark names files that are not there:", absent);
	process.exit(1);
}

console.log(
	`ok: the popup's scripts evaluate, every id they need is in the markup, and all ${marks.length} mark files are there`,
);
