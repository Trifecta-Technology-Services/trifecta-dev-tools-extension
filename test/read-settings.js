// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// Where the settings-page read is allowed to go, and what it concludes, run
// with `node test/read-settings.js`.
//
// The read is the other half of the write that `write-fields.js` pins, and it
// carries the same risk. It is injected into every frame of the active tab and
// fetches with the page's own session, so a tab that has navigated since the
// panel named its environment would have it reading a stranger's page — and
// what comes back is stored against the environment the panel named, where it
// decides whether the controls appear at all and what colour the mark is.
//
// It doubles as the admin check. TRIRIGA turns an account without the rights
// away from this page by redirecting it to `unauthorized.jsp`, and only that
// landing is a refusal: reading any other redirect as one would hide the
// controls from somebody entitled to them, which this extension has shipped
// once already.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const root = path.join(__dirname, "..");

// Where the panel says the environment is, and the application path prefix
// `probeFrame` read off the page.
const PANEL = "https://tririga.example.com";
const BASE = "/html/en/default";

// The one request the read is allowed to make: absolute, and on the origin
// the panel named.
const PAGE = `${PANEL}${BASE}/admin/wfAgentSetting.jsp`;

/**
 * A stand-in for `wfAgentSetting.jsp` as TRIRIGA sends it, parsed.
 *
 * The values are the real page's, and the mode is a marked option rather than
 * a first one: a read that fell back to `select.value` would still come back
 * with something, and would still be wrong.
 *
 * @returns {object} Enough of a document for `probeSettingsPage`
 */
function fakePage() {
	const select = (marked, options) => ({
		tagName: "SELECT",
		options,
		querySelector: (selector) => {
			assert.strictEqual(selector, "option[selected]");
			return options.find((option) => option.value === marked) || null;
		},
	});

	// The attribute rather than the property, which is what the page sent.
	const input = (value) => ({
		tagName: "INPUT",
		getAttribute: (name) => (name === "value" ? value : null),
	});

	const controls = {
		wfInstanceRecordingMode: select("ALWAYS", [
			{ value: "ERRORS_ONLY", textContent: "Errors Only" },
			{
				value: "ALWAYS",
				textContent: "Always *** NEVER USE IN A PRODUCTION SYSTEM! ***",
			},
		]),
		debugIMSOMode: select("NORMAL", [
			{ value: "NORMAL", textContent: "NORMAL" },
			{ value: "DEBUG", textContent: "DEBUG*** NEVER USE IN A PRODUCTION SYSTEM! ***" },
		]),
		wfMaxThreads: input("80"),
		wfMaxActivePerUser: input("5"),
	};

	return { getElementById: (id) => controls[id] || null };
}

/**
 * The answer a redirect gives: a perfectly good 200, with where it landed the
 * only thing that says a redirect happened at all.
 *
 * @param {string} landed - The URL the environment settled on
 * @returns {object} Enough of a `Response`
 */
function redirectTo(landed) {
	return {
		ok: true,
		type: "basic",
		status: 200,
		redirected: true,
		url: landed,
		text: async () => "",
	};
}

/**
 * Runs the read against a tab, and reports everything it touched.
 *
 * @param {string} [answer] - What the environment serves: `page` for the
 *   settings page, `refusal` for the redirect to `unauthorized.jsp` an
 *   account without the rights is given, `login` for a redirect anywhere else
 * @param {string} [at] - The origin the tab is on by the time the probe runs,
 *   which is `PANEL` unless it has navigated since
 * @param {boolean[]} [frames] - The frames to inject into, true for the top
 *   one. Chrome answers with one entry per frame.
 * @returns {Promise<object>} What `readMode` answered, what each frame said,
 *   every URL asked for, how it was asked, and what was stored
 */
async function probe(answer = "page", at = PANEL, frames = [true, false]) {
	const fetched = [];
	const stored = {};
	const frameResults = [];
	let asked = null;

	const topWindow = {};
	topWindow.top = topWindow;
	const childWindow = { top: topWindow };

	const context = {
		console,
		setTimeout,
		clearTimeout,
		URL,
		URLSearchParams,
		AbortSignal,
		Date,
		Promise,
		window: topWindow,
		location: { origin: at },
		DOMParser: class {
			parseFromString() {
				return fakePage();
			}
		},
		async fetch(url, init) {
			// A string, because the real code now hands `fetch` an absolute
			// URL rather than a root-relative path.
			fetched.push(String(url));
			asked = init;
			if (answer === "refusal") {
				return redirectTo(`${at}${BASE}/unauthorized.jsp`);
			}
			if (answer === "login") {
				return redirectTo(`${at}/login.jsp`);
			}
			return {
				ok: true,
				type: "basic",
				status: 200,
				redirected: false,
				url: String(url),
				text: async () => "<html>the settings page</html>",
			};
		},
		chrome: {
			storage: {
				session: {
					get: async (key) => (key in stored ? { [key]: stored[key] } : {}),
					set: async (pairs) => Object.assign(stored, pairs),
				},
			},
			scripting: {
				// The real thing serialises `func` into every frame. Here it
				// is called once per frame, which is what makes the injected
				// code reachable from a test at all.
				executeScript: async ({ target, func, args }) => {
					assert.ok(target.allFrames, "the probe has to go into every frame");
					for (const isTop of frames) {
						context.window = isTop ? topWindow : childWindow;
						frameResults.push(await func(...args));
					}
					return frameResults.map((result) => ({ result }));
				},
			},
		},
	};
	context.globalThis = context;
	vm.createContext(context);

	for (const file of ["settings.js", "keepAlive.js", "adminConsole.js"]) {
		vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
			filename: file,
		});
	}

	const answered = await context.triChromeToolsAdmin.readMode({
		tabId: 1,
		base: BASE,
		origin: PANEL,
	});

	return { answered, frameResults, fetched, asked, stored };
}

async function main() {
	// The ordinary case, and the one every guard below is measured against:
	// without it, a read that never worked at all would pass the lot.
	const home = await probe();
	assert.ok(home.answered, "the page was there and the read came back with nothing");
	assert.deepStrictEqual(
		home.fetched,
		[PAGE],
		// A page can carry a `<base href>`, and `fetch` honours it, so a
		// root-relative path would follow it to whatever host that names,
		// with `location` still saying this one.
		`the read asked for ${home.fetched.join(", ") || "nothing"}`,
	);
	assert.strictEqual(
		home.asked.credentials,
		"same-origin",
		// Sent without the session cookie, the environment serves the
		// sign-in page instead, and a verdict read off that is about nothing.
		`the read was sent with credentials: ${home.asked.credentials}`,
	);
	assert.strictEqual(home.answered.wf.mode, "ALWAYS", `wf came back as ${home.answered.wf.mode}`);
	assert.strictEqual(
		home.answered.imso.mode,
		"NORMAL",
		`imso came back as ${home.answered.imso.mode}`,
	);
	assert.strictEqual(
		home.answered.threads.mode,
		"80",
		`threads came back as ${home.answered.threads.mode}`,
	);
	assert.strictEqual(
		home.answered.perUser.mode,
		"5",
		`perUser came back as ${home.answered.perUser.mode}`,
	);
	// The page's own options, which is the whole reason it is parsed rather
	// than pattern-matched. Copied out with this file's own `Array.from`,
	// because an array built inside the context has that context's prototype
	// and `deepStrictEqual` compares prototypes too.
	assert.deepStrictEqual(
		Array.from(home.answered.wf.options, (option) => option.value),
		["ERRORS_ONLY", "ALWAYS"],
		"the options did not come from the page",
	);
	// One frame answered, not two. A child frame answering as well would
	// have the panel reading whichever one Chrome happened to list first.
	const answers = home.frameResults.filter(Boolean);
	assert.strictEqual(answers.length, 1, `${answers.length} frames answered`);
	const against = Object.keys(home.stored);
	assert.strictEqual(against.length, 1, `it stored ${against.length} things`);
	assert.ok(against[0].endsWith(PANEL), `it stored against ${against[0]}`);
	console.log("ok: the settings page — four cards, one request, one frame answering");

	// The tab navigated between the panel's read and this probe: a session
	// timeout sending it to a sign-in host is the ordinary way. What comes
	// back is stored against the environment the panel named and decides
	// what the popup shows for it, so reading someone else's page here is
	// worse than not reading one at all.
	const away = await probe("page", "https://elsewhere.example.com");
	assert.strictEqual(
		away.answered,
		null,
		`reading another host answered ${JSON.stringify(away.answered)}`,
	);
	assert.deepStrictEqual(
		away.fetched,
		[],
		`the page was asked for ${away.fetched.join(", ")}`,
	);
	assert.deepStrictEqual(
		Object.keys(away.stored),
		[],
		`it stored ${Object.keys(away.stored).join(", ")}`,
	);
	console.log("ok: the tab moved — nothing read, nothing fetched, nothing stored");

	// Injected into every frame because naming one needs its id, and an id
	// read a moment earlier is a promise this page does not keep. So every
	// frame but the top one has to stand down on its own, and a tab with no
	// top frame of ours in it must not produce a verdict from a child.
	const inner = await probe("page", PANEL, [false, false]);
	assert.strictEqual(
		inner.answered,
		null,
		`a child frame answered ${JSON.stringify(inner.answered)}`,
	);
	assert.deepStrictEqual(
		inner.fetched,
		[],
		`a child frame asked for ${inner.fetched.join(", ")}`,
	);
	console.log("ok: no top frame — every child frame stood down");

	// An account without the rights. This is the one redirect that means
	// something, and the extension needs it: it is what hides the controls
	// from somebody who cannot use them.
	const refused = await probe("refusal");
	assert.ok(refused.answered, "the refusal came back as nothing at all");
	assert.strictEqual(
		refused.answered.refused,
		true,
		`unauthorized.jsp answered ${JSON.stringify(refused.answered)}`,
	);
	const remembered = Object.values(refused.stored)[0];
	assert.strictEqual(
		remembered && remembered.refused,
		true,
		`it stored ${JSON.stringify(remembered)}`,
	);
	console.log("ok: unauthorized.jsp — refused, and remembered as a refusal");

	// Any other redirect — a sign-in page, a home page — is left as not
	// knowing. It may mean the session has gone, which is a different thing
	// to say and is said by the write instead; taken as a refusal it would
	// hide the controls from an account entitled to them.
	const login = await probe("login");
	assert.strictEqual(
		login.answered,
		null,
		`a sign-in redirect answered ${JSON.stringify(login.answered)}`,
	);
	assert.deepStrictEqual(
		Object.keys(login.stored),
		[],
		`it stored ${Object.keys(login.stored).join(", ")}`,
	);
	console.log("ok: a redirect anywhere else — not knowing, and not a refusal");
}

main().catch((err) => {
	console.error(String((err && err.message) || err));
	process.exit(1);
});
