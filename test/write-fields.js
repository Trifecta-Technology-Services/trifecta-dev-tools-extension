// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// What a write actually puts on the wire, run with `node test/write-fields.js`.
//
// The browser's own save sends four fields: the anti-CSRF token, the control,
// the `…Action` flag and the Save button. An earlier version of this code
// echoed back every hidden field in the control's form as well. Where the
// Admin Console wraps its settings in one form rather than giving each its
// own, that handed the page the other settings' `…Action` flags too, and the
// page took them as an instruction to save those settings — with nothing
// behind them, because the post carried only the one being changed. Saving In
// Memory Smart Object mode wrote -1 into the thread counts.
//
// So this pins the field set, against each shape the page might have, and
// pins the refusal where the page carries a hidden field this does not know:
// one stranger is the token, more than one is a page to leave alone.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const root = path.join(__dirname, "..");

// Any name that is not one of the settings' own will do: the real one is
// generated per session, which is why the code finds it by elimination.
const TOKEN = "exampleTokenName";
const TOKEN_VALUE = "example-token-value";

// Every `…Action` flag the page carries, the one being written included.
const FLAGS = [
	"saveInMemorySmartObjectModeAction",
	"saveWfMaxThreadsAction",
	"saveWfMaxActivePerUserAction",
];

/**
 * A stand-in for the parsed settings page.
 *
 * @param {boolean} shared - True where every setting sits in one form, false
 *   where each has its own
 * @param {string} held - What the page says `wfMaxThreads` currently holds
 * @param {string[]} extra - Hidden fields that are neither ours nor the token
 * @returns {object} Enough of a document for `postAgentSetting`
 */
function fakePage(shared, held, extra) {
	const hidden = [{ name: TOKEN, value: TOKEN_VALUE }].concat(
		(shared ? FLAGS : ["saveWfMaxThreadsAction"]).concat(extra).map((name) => ({
			name,
			value: "0",
		})),
	);

	const all = (selector) => {
		assert.strictEqual(selector, 'input[type="hidden"][name]');
		return hidden;
	};

	const form = { querySelectorAll: all };
	const page = { querySelectorAll: all };

	page.getElementById = (id) =>
		id === "wfMaxThreads"
			? {
					tagName: "INPUT",
					getAttribute: (name) => (name === "value" ? held : null),
					// A page with no form at all is the third shape, and the
					// token still has to be found: `postAgentSetting` falls
					// back to the document.
					closest: () => (shared === null ? null : form),
				}
			: null;

	return page;
}

// Where the panel says the environment is. The injected code posts by path,
// so the page's own origin is what decides whether it posts at all.
const PANEL = "https://tririga.example.com";

/**
 * Tries to write max threads against a page of the given shape.
 *
 * @param {boolean|null} shared - One form for everything, one each, or (null)
 *   no form at all
 * @param {string[]} [extra] - Hidden fields the page carries that are neither
 *   a setting of ours nor the token
 * @param {string} [at] - The origin the tab is on by the time Apply is
 *   pressed, which is `PANEL` unless it has navigated
 * @param {string} [key] - Which setting to write: `threads` goes through
 *   `postAgentSetting` and the settings page, `wf` through `postMode` and the
 *   servlet
 * @param {string} [answer] - What the post comes back as: `page` for the
 *   settings page, `redirect` for the redirect a timed-out session or an
 *   account without the rights is given
 * @returns {Promise<object>} What `write` answered, what was posted, and every
 *   URL the page was asked for
 */
async function attempt(shared, extra = [], at = PANEL, key = "threads", answer = "page") {
	let sent = null;
	let held = "80";
	const fetched = [];
	// A mode for the servlet, a number for the settings page.
	const target = key === "wf" ? "ALWAYS" : "100";

	const win = {};
	win.top = win;

	const context = {
		console,
		setTimeout,
		clearTimeout,
		URL,
		URLSearchParams,
		AbortSignal,
		Date,
		Promise,
		window: win,
		location: { origin: at },
		DOMParser: class {
			parseFromString() {
				return fakePage(shared, held, extra);
			}
		},
		async fetch(url, init) {
			// A string, because the real code now hands `fetch` an absolute
			// URL rather than a root-relative path.
			fetched.push(String(url));
			if (init && init.method === "POST") {
				sent = new URLSearchParams(init.body);
				// The page answers a save by rendering what it now holds.
				held = sent.get("wfMaxThreads");
				// Every post, not only the redirected ones: a post that
				// lost this would follow a 307 or 308 and send the body
				// again, anti-forgery field and all, to wherever it points.
				// The writers' own `catch` turns this into `network`, so any
				// case that posts fails its own assertion.
				if (init.redirect !== "manual") {
					throw new Error(`a post was sent with redirect: ${init.redirect}`);
				}
				if (answer === "redirect") {
					// `manual` hands back an opaque response — status 0, no
					// body, nothing followed.
					return { ok: false, type: "opaqueredirect", status: 0, url, text: async () => "" };
				}
			}
			return {
				ok: true,
				type: "basic",
				status: 200,
				redirected: false,
				url,
				text: async () => "",
			};
		},
		chrome: {
			storage: {
				session: {
					get: async () => ({}),
					set: async () => {},
				},
			},
			scripting: {
				// The real thing serialises `func` into the page. Here it is
				// simply called, which is what makes the injected code
				// reachable from a test at all.
				executeScript: async ({ func, args }) => [{ result: await func(...args) }],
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

	const wrote = await context.triChromeToolsAdmin.write(
		{ tabId: 1, base: "/html/en/default", origin: PANEL },
		key,
		target,
	);

	return { wrote, sent, fetched };
}

/**
 * The fields a write put on the wire against a page of the given shape.
 *
 * @param {boolean|null} shared - As `attempt` takes it
 * @returns {Promise<string[]>} The field names the POST carried, sorted
 */
async function fieldsSent(shared) {
	const { wrote, sent, fetched } = await attempt(shared);
	assert.ok(wrote.ok, `the write should have landed: ${JSON.stringify(wrote)}`);
	assert.ok(sent, "nothing was posted");
	// Every request absolute and on the panel's own origin. A page can carry
	// a `<base href>`, and `fetch` honours it, so a root-relative path would
	// follow it to another host with `location` still saying this one.
	for (const asked of fetched) {
		assert.ok(asked.startsWith(`${PANEL}/`), `a request went to ${asked}`);
	}
	return [...sent.keys()].sort();
}

const WANTED = [TOKEN, "saveWfMaxThreads", "saveWfMaxThreadsAction", "wfMaxThreads"].sort();

async function main() {
	for (const [shape, shared] of [
		["one form per setting", false],
		["one form for every setting", true],
		["no form at all", null],
	]) {
		const got = await fieldsSent(shared);
		assert.deepStrictEqual(
			got,
			WANTED,
			`with ${shape}, the post carried ${got.join(", ")}`,
		);
		console.log(`ok: ${shape} — ${got.length} fields, none of them another setting's`);
	}

	// A page carrying a hidden field this does not know about. The token is
	// recognised by being the only stranger, so a second one makes it a
	// guess — and guessing is what wrote -1 into the thread counts.
	const { wrote, sent } = await attempt(false, ["aFieldFromAnotherRelease"]);
	assert.strictEqual(wrote.ok, false, "a second stranger should have stopped the write");
	assert.strictEqual(wrote.reason, "token", `refused for ${wrote.reason}`);
	assert.strictEqual(sent, null, "nothing should have been posted");
	console.log("ok: a hidden field it does not know — refused, and nothing posted");

	// The tab navigated between the panel's read and the Apply — a session
	// timeout sending it to a sign-in host is the ordinary way. The write is
	// aimed by path, so without this it lands on whoever answers now.
	for (const [where, key] of [
		["the settings page", "threads"],
		["the servlet", "wf"],
	]) {
		const away = await attempt(false, [], "https://elsewhere.example.com", key);
		assert.strictEqual(
			away.wrote.ok,
			false,
			`writing ${where} from another host should have been stopped`,
		);
		assert.strictEqual(away.wrote.reason, "lost", `refused for ${away.wrote.reason}`);
		assert.strictEqual(away.sent, null, "nothing should have been posted");
		assert.deepStrictEqual(
			away.fetched,
			[],
			`the page was asked for ${away.fetched.join(", ")}`,
		);
		console.log(`ok: the tab moved, ${where} — refused, and nothing fetched at all`);
	}

	// A session that has gone, or an account without the rights: TRIRIGA
	// answers the post with a redirect, and `redirect: "manual"` means the
	// body followed it nowhere. What the panel then says still has to be
	// about the session rather than about the network, which is what
	// `redirect: "error"` got wrong.
	for (const [who, key, reason] of [
		["the settings page", "threads", "no-control"],
		["the servlet", "wf", "not-json"],
	]) {
		const sent = await attempt(false, [], PANEL, key, "redirect");
		assert.strictEqual(sent.wrote.ok, false, `a redirected post counted as written on ${who}`);
		assert.strictEqual(
			sent.wrote.reason,
			reason,
			`${who} answered with a redirect and the panel was told ${sent.wrote.reason}`,
		);
		console.log(`ok: ${who} redirected the post — ${reason}, not a network failure`);
	}
}

main().catch((err) => {
	console.error(String((err && err.message) || err));
	process.exit(1);
});
