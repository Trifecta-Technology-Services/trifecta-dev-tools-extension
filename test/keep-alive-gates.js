// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.

// Who may ask for a session check, and which environments one may reach, run
// with `node test/keep-alive-gates.js`.
//
// The keep-alive loop injects a fetch into every frame of every tab on an
// origin, and it decides that origin from two things that are not promises:
// a message, and a record the alarm read out of `storage.session`. So there
// are two gates, and this pins both.
//
// The listener takes only the extension's own pages. A content script carries
// a `tab` on its sender and an extension page does not, and the sender's URL
// has to sit under the extension's own origin. A web page cannot reach
// `chrome.runtime` at all without `externally_connectable`, which this
// extension does not declare — but that is the manifest's doing, not the
// handler's, and the handler should not be the thing resting on it.
//
// `touch` vets the origin itself, because the alarm reaches it with no sender
// to vet. A site removed on the settings page leaves its switch behind in
// `storage.session` until the browser closes, and a held grant of every site
// would otherwise turn every stored origin into somewhere this injects. The
// site list decides, and an unreadable one decides no.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const root = path.join(__dirname, "..");
const OWN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop/";
// Firefox's pages live under a per-install UUID rather than the add-on id.
const FIREFOX = "moz-extension://0e8b2e57-8bd1-4b2d-8eeb-a5a2991c8712/";
const SITE = "https://tririga.example.com";
const OTHER = "https://not-on-the-list.example.com";
// The same host as SITE on the port TRIRIGA often sits on.
const PORTED = "https://tririga.example.com:9443";

/**
 * Builds the worker's world with the keep-alive switch already on.
 *
 * @param {string[]} sites - The `sites` setting, as the settings page writes it
 * @param {object} [options]
 * @param {string} [options.own] - The extension's own base URL, which is what
 *   tells the code which browser it is in
 * @param {object[]} [options.tabs] - What `chrome.tabs.query` hands back
 * @returns {object} The context, plus what the run reached for
 */
function world(sites, { own = OWN, tabs = [{ id: 1 }] } = {}) {
	const injected = [];
	const queried = [];
	let listener = null;
	let onAlarm = null;

	const stored = { [`triChromeTools.stay:${SITE}`]: { on: true, since: 1 }, [`triChromeTools.stay:${OTHER}`]: { on: true, since: 1 } };

	const context = {
		console: { log() {}, warn() {}, error() {}, debug() {} },
		setTimeout,
		clearTimeout,
		URL,
		Date,
		Promise,
		chrome: {
			runtime: {
				getManifest: () => ({ version: "1.0.0" }),
				getURL: (suffix) => `${own}${suffix}`,
				onMessage: { addListener: (fn) => { listener = fn; } },
			},
			alarms: {
				onAlarm: { addListener: (fn) => { onAlarm = fn; } },
				get: async () => ({ name: "triChromeTools.keepAlive" }),
				create: async () => {},
				clear: async () => {},
			},
			tabs: {
				onUpdated: { addListener() {} },
				query: async ({ url }) => { queried.push(url); return tabs; },
			},
			scripting: {
				executeScript: async ({ target }) => { injected.push(target.tabId); return [{ result: { ok: true, status: 404 } }]; },
			},
			storage: {
				// `null` stands for a settings area that cannot be read at
				// all. That is a different thing to an empty list: an empty
				// one is answered, and an unreadable one is what the fallback
				// in `read()` has to hold for.
				sync: {
					get:
						sites === null
							? async () => {
									throw new Error("the settings area cannot be read");
								}
							: async (defaults) => ({ ...defaults, sites }),
				},
				session: {
					onChanged: { addListener() {} },
					get: async (key) => (key === null ? { ...stored } : key in stored ? { [key]: stored[key] } : {}),
					set: async (pairs) => Object.assign(stored, pairs),
					remove: async (key) => { delete stored[key]; },
				},
			},
		},
	};
	context.globalThis = context;
	vm.createContext(context);

	for (const file of ["settings.js", "keepAlive.js"]) {
		vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
	}
	context.triChromeToolsKeepAlive.install();

	return {
		context,
		injected,
		queried,
		stored,
		poke: (message, sender) => listener(message, sender),
		// What Chrome does every four minutes, with no sender to vet.
		fire: () => onAlarm({ name: "triChromeTools.keepAlive" }),
	};
}

const POKE = "triChromeTools.keepAlive.changed";

/**
 * Lets the listener's own promise chain settle before anything is asserted.
 *
 * @returns {Promise<void>}
 */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

(async () => {
	// ---------------------------------------------------------- the sender

	// A content script asking. It runs on a TRIRIGA page, in the isolated
	// world, and it has no business starting a session check.
	let run = world([`${SITE}/*`]);
	run.poke({ action: POKE, origin: SITE, on: true }, { tab: { id: 7 }, url: `${SITE}/html/en/default/x.jsp` });
	await settled();
	assert.deepStrictEqual(run.injected, [], "a sender with a tab is a content script, not one of our pages");

	// An extension page, but not ours. Chrome will not deliver this, and the
	// handler still should not take it.
	run = world([`${SITE}/*`]);
	run.poke({ action: POKE, origin: SITE, on: true }, { url: "chrome-extension://someoneelsesextensionidhere11/popup.html" });
	await settled();
	assert.deepStrictEqual(run.injected, [], "only pages under this extension's own origin may ask");

	// One of our own pages, but in a tab. An extension page opened in a tab
	// does carry a `tab` on its sender, and `options.html` is opened in one;
	// it loads neither `keepAlive.js` nor the switch, so this turns nothing
	// away today. Pinned so that moving the switch there is a red test rather
	// than a switch that quietly does nothing.
	run = world([`${SITE}/*`]);
	run.poke({ action: POKE, origin: SITE, on: true }, { tab: { id: 3 }, url: `${OWN}options.html` });
	await settled();
	assert.deepStrictEqual(run.injected, [], "an extension page in a tab is narrowed out too");

	// No sender at all, and a sender with no URL.
	for (const sender of [undefined, {}, { url: "" }]) {
		run = world([`${SITE}/*`]);
		run.poke({ action: POKE, origin: SITE, on: true }, sender);
		await settled();
		assert.deepStrictEqual(run.injected, [], `a sender of ${JSON.stringify(sender)} may not ask`);
	}

	// Our own popup. This one goes through.
	run = world([`${SITE}/*`]);
	run.poke({ action: POKE, origin: SITE, on: true }, { url: `${OWN}popup.html` });
	await settled();
	assert.deepStrictEqual(run.injected, [1], "the extension's own popup may ask");
	assert.deepStrictEqual(run.queried, [`${SITE}/*`], "and it reaches only tabs on the origin it named");

	// ---------------------------------------------------------- the origin

	// An origin the popup named that is not on the list. The message is from
	// our own page, so only the origin gate stands between it and an
	// injection.
	run = world([`${SITE}/*`]);
	run.poke({ action: POKE, origin: OTHER, on: true }, { url: `${OWN}popup.html` });
	await settled();
	assert.deepStrictEqual(run.injected, [], "an origin off the site list is not injected into");

	// The alarm, which arrives with no sender at all, so the origin gate is
	// the only one there is. Storage holds a switch for two origins and only
	// one of them is still on the list — which is what a site removed on the
	// settings page leaves behind, since the switch outlives it until the
	// browser closes.
	run = world([`${SITE}/*`]);
	assert.deepStrictEqual(
		Object.keys(await run.context.triChromeToolsKeepAlive.all()).sort(),
		[OTHER, SITE].sort(),
		"storage holds a switch for both origins, including the one off the list",
	);

	run.fire();
	await settled();
	assert.deepStrictEqual(
		run.queried,
		[`${SITE}/*`],
		"the alarm reaches only the origin still on the list, and never asks about the other",
	);
	assert.deepStrictEqual(run.injected, [1], "and injects once, into the tab on that origin");

	// An empty site list, which is what `DEFAULTS` ships and so what a fresh
	// install has until the developer adds an environment: no origin is
	// TRIRIGA yet, so none is reached. Read normally — the unreadable case
	// is the one below.
	run = world([]);
	run.poke({ action: POKE, origin: SITE, on: true }, { url: `${OWN}popup.html` });
	await settled();
	assert.deepStrictEqual(run.injected, [], "an empty site list refuses every origin");

	// And a settings area that cannot be read at all, which is the case the
	// fallback in `read()` exists for: it hands back the defaults, where
	// `sites` is empty, so every origin is refused rather than waved through.
	// Were that fallback ever changed to return a last-known or broad list,
	// this is what would catch it.
	run = world(null);
	run.poke({ action: POKE, origin: SITE, on: true }, { url: `${OWN}popup.html` });
	await settled();
	assert.deepStrictEqual(run.injected, [], "an unreadable site list refuses every origin");

	// A refused origin is not written to either: turning the switch off here
	// would destroy state over what may be a passing storage error.
	run = world([`${SITE}/*`]);
	const before = JSON.stringify(run.stored);
	run.poke({ action: POKE, origin: OTHER, on: true }, { url: `${OWN}popup.html` });
	await settled();
	assert.strictEqual(JSON.stringify(run.stored), before, "a refused origin leaves storage alone");

	// An all-sites pattern sitting in `sites` is not a licence to inject
	// anywhere: the content scripts are never registered against one either.
	run = world(["https://*/*"]);
	run.poke({ action: POKE, origin: OTHER, on: true }, { url: `${OWN}popup.html` });
	await settled();
	assert.deepStrictEqual(run.injected, [], "an all-sites pattern in the list reaches nothing");

	// ---------------------------------------------------------- the port

	// Chrome keeps the port: the site list does not admit the same host on
	// another port (though Chrome's own grant would match it), and the tab is
	// asked for with the port in it.
	run = world([`${SITE}/*`]);
	run.poke({ action: POKE, origin: PORTED, on: true }, { url: `${OWN}popup.html` });
	await settled();
	assert.deepStrictEqual(run.injected, [], "in Chrome a site without a port does not admit another port");

	run = world([`${PORTED}/*`]);
	run.poke({ action: POKE, origin: PORTED, on: true }, { url: `${OWN}popup.html` });
	await settled();
	assert.deepStrictEqual(run.queried, [`${PORTED}/*`], "in Chrome the tab is found with its port");

	// Firefox cannot match a port, so the settings page stores the host alone.
	// The environment on :9443 is then on the list, the tabs are asked for by
	// host, and only the one on the origin's own port is touched. The tab on
	// the default port comes first, so finding it by host alone would reach it.
	const onBothPorts = [
		{ id: 2, url: `${SITE}/html/en/default/x.jsp` },
		{ id: 1, url: `${PORTED}/html/en/default/x.jsp` },
	];
	run = world([`${SITE}/*`], { own: FIREFOX, tabs: onBothPorts });
	run.poke({ action: POKE, origin: PORTED, on: true }, { url: `${FIREFOX}popup.html` });
	await settled();
	assert.deepStrictEqual(run.queried, [`${SITE}/*`], "Firefox asks for the host without its port");
	assert.deepStrictEqual(run.injected, [1], "and touches only the tab on the origin's own port");

	// And the other way round: a switch on the default port leaves the tab on
	// :9443 alone, which a prefix match on the URL would not.
	run = world([`${SITE}/*`], { own: FIREFOX, tabs: [...onBothPorts].reverse() });
	run.poke({ action: POKE, origin: SITE, on: true }, { url: `${FIREFOX}popup.html` });
	await settled();
	assert.deepStrictEqual(run.injected, [2], "a switch on the default port touches only that port's tab");

	// Both gates still hold there: a stranger's page, and a host off the list.
	// Each world hands back a tab on the very origin asked about, so the port
	// filter cannot hide a missing site-list check: only the gate stands in
	// the way.
	run = world([`${SITE}/*`], { own: FIREFOX, tabs: onBothPorts });
	run.poke({ action: POKE, origin: PORTED, on: true }, { url: "moz-extension://someone-elses-uuid/popup.html" });
	await settled();
	assert.deepStrictEqual(run.injected, [], "in Firefox too, only this extension's own pages may ask");

	for (const stranger of [`${OTHER}:9443`, "https://tririga.example.com.evil.example:9443"]) {
		run = world([`${SITE}/*`], { own: FIREFOX, tabs: [{ id: 5, url: `${stranger}/html/en/default/x.jsp` }] });
		run.poke({ action: POKE, origin: stranger, on: true }, { url: `${FIREFOX}popup.html` });
		await settled();
		assert.deepStrictEqual(run.queried, [], `${stranger} is refused before any tab is looked for`);
		assert.deepStrictEqual(run.injected, [], `${stranger} is not injected into`);
	}

	console.log("ok: only this extension's own pages may ask for a check, and only for an origin on the site list");
})();
