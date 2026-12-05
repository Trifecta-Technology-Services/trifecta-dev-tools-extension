// adminConsole.js

// Workflow instance recording, driven from the extension popup.
//
// Everything else this extension does is a browser preference: stored in
// `chrome.storage.sync`, read when a page loads, and visible only to the
// person who set it. This file is the exception. Workflow logging is server
// state, so a change made here lands on the TRIRIGA environment itself and
// applies to everybody using it. That is why the popup names the host before
// it writes anything, and why nothing is written without a deliberate click.
//
// The setting is written by posting the Admin Console's own servlet rather
// than by driving the Admin Console's UI, which is what lets the popup work
// from any TRIRIGA page. A control you can only reach from the page that
// already has it is not worth having. The contract was read off the wire:
//
//   POST <base>/admin/wf/wf-config-servlet
//   Content-Type: application/x-www-form-urlencoded
//   action=setWFInstanceRecording&WF_INSTANCE_SAVE=<value>&_=
//   -> 200 {"WF_INSTANCE_SAVE":"<value>"}
//
// One XHR, no redirect, no page reload, and no CSRF token in the payload;
// the session cookie is the whole of the authentication. The response echoes
// the value back, so the write confirms itself and nothing has to be read
// again afterwards.
//
// Note that the dropdown is `wfInstanceRecordingMode` but the field posts as
// `WF_INSTANCE_SAVE`: the page's own script renames it, so going by the
// select's id would be a dead end.
//
// Exposed on `globalThis` rather than exported, because the popup is a plain
// page script and the injected functions below have to be serialisable.
(() => {
	// The modes, as the servlet accepts them. TRIRIGA's own option text reads
	// as an instruction rather than a name and is too long for a 340px panel,
	// so `label` is what the popup shows and `full` is what the page says.
	//
	// This list is only the fallback for a tab that is not the Admin Console
	// and so has no dropdown to read. Where there is one, its options win, so
	// an environment on a different release shows its own.
	const MODES = Object.freeze([
		{ value: "ERRORS_ONLY", label: "Errors only", full: "Errors Only" },
		{
			value: "DATA_LOAD",
			label: "Data loading — never save",
			full: "Data Loading, bypass all instances and never save",
		},
		{
			value: "PER_WORKFLOW_ALWAYS",
			label: "As configured in the workflow",
			full: "As configured in the workflow",
		},
		{
			value: "ALWAYS",
			label: "Always",
			full: "Always *** NEVER USE IN A PRODUCTION SYSTEM! ***",
			danger: true,
		},
		{
			value: "TRIRIGAWEB.properties",
			label: "Restore from TRIRIGAWEB.properties",
			full: "Restore from TRIRIGAWEB.properties",
		},
	]);

	const SHORT = new Map(MODES.map((mode) => [mode.value, mode.label]));

	// What makes a mode worth warning about is read out of the page's own
	// text where there is any: TRIRIGA already shouts about the dangerous one
	// in the option's label, so matching on that keeps the warning correct if
	// IBM ever flags another.
	const DANGEROUS = /never use .{0,40}production/i;

	/**
	 * The short label for a mode.
	 *
	 * @param {{ value: string, label?: string }} mode - Ours or the page's
	 * @returns {string} The short label, or the page's own where unknown
	 */
	function modeLabel(mode) {
		return SHORT.get(mode.value) || mode.label || mode.value;
	}

	/**
	 * Whether a mode is one to warn about.
	 *
	 * @param {{ full?: string, label?: string, danger?: boolean }} mode - As
	 *   `read` returned it
	 * @returns {boolean} True when TRIRIGA's own text carries the warning
	 */
	function isDangerous(mode) {
		return Boolean(mode.danger) || DANGEROUS.test(mode.full || "");
	}

	// ---------------------------------------------------------------- probe

	/**
	 * Reports what one frame can tell us. Injected into every frame of the
	 * active tab, in the isolated world, because it only reads.
	 *
	 * Two things are worth having. The Admin Console's dropdown, where the
	 * tab happens to be showing it, is the only way to learn the mode in
	 * force. And every TRIRIGA page carries the application's path prefix,
	 * which is what the servlet has to be posted under: it is `/html/en/
	 * default` on a stock English install, but the language and the skin are
	 * both segments of it, so reading it off the page beats assuming it.
	 *
	 * @returns {object} What this frame knows
	 */
	function probeFrame() {
		const match = location.pathname.match(/^(.*?\/html\/[^/]+\/[^/]+)\//);
		const select = document.getElementById("wfInstanceRecordingMode");
		const isSelect = Boolean(select) && select.tagName === "SELECT";

		return {
			host: location.host,
			// Scheme and host together, which is what the popup needs to
			// scope the stay signed in switch and what the worker needs to
			// find a tab on this environment later.
			origin: location.origin,
			base: match ? match[1] : null,
			mode: isSelect ? select.value : null,
			options: isSelect
				? Array.from(select.options).map((option) => ({
						value: option.value,
						full: (option.textContent || "").replace(/\s+/g, " ").trim(),
					}))
				: null,
		};
	}

	// ----------------------------------------------------- the settings page

	/**
	 * Fetches the Workflow Agent settings page and reads its dropdown.
	 *
	 * The mode in force is not something the servlet will answer for, so
	 * until now it was only known when the tab happened to be showing the
	 * Admin Console. It can be had anywhere, though, by asking for the page
	 * that carries the dropdown and reading what came back: a GET of a
	 * settings page renders the current values and changes nothing.
	 *
	 * Injected into the page so the request is same-origin and carries the
	 * session cookie, like the write it goes with.
	 *
	 * It doubles as the admin check, which is why it is worth asking for a
	 * page that exists rather than for the inert path an earlier version
	 * used. TRIRIGA turns an account without the rights away from here by
	 * redirecting it to `unauthorized.jsp`, which is a plain answer to the
	 * plain question, and one that an account with the rights never gets.
	 *
	 * @param {string} base - The application path prefix, from `probeFrame`
	 * @returns {Promise<object|null>} `{ mode, options }` where the page was
	 *   read, with a null mode if it did not say which is in force;
	 *   `{ refused: true }` where the account was turned away; or null where
	 *   neither could be established
	 */
	async function probeSettingsPage(base) {
		// TRIRIGA's own name for the page it sends an account to when it will
		// not let it in. Matched as a whole path segment, and only to decide
		// between a refusal and not knowing, so a release that renames it
		// costs the verdict rather than getting it backwards.
		const UNAUTHORISED = /(?:^|\/)unauthori[sz]ed(?:\.[a-z0-9]+)?(?:\/|$)/i;

		let response;
		try {
			response = await fetch(`${base}/admin/wfAgentSetting.jsp`, {
				method: "GET",
				credentials: "same-origin",
				cache: "no-store",
				// The panel waits on this, so an environment that is up but
				// stuck must not leave it blank.
				signal: AbortSignal.timeout(4000),
			});
		} catch (err) {
			return null;
		}

		// The refusal arrives as a redirect with a perfectly good 200 at the
		// end of it, so where it landed is the only thing that says so. Any
		// other redirect — a login page, a home page — is left as not
		// knowing: it may mean the session has gone, which is a different
		// thing to say and is said by the write instead.
		if (response.redirected) {
			let landed = "";
			try {
				landed = new URL(response.url).pathname;
			} catch (err) {
				landed = "";
			}
			if (UNAUTHORISED.test(landed)) return { refused: true };
			return null;
		}

		// Read after the redirect, not before it, because a refusal is worth
		// having whatever status the page it lands on carries.
		if (!response.ok) return null;

		let body;
		try {
			body = await response.text();
		} catch (err) {
			return null;
		}

		// Parsed rather than pattern-matched, so the options arrive as the
		// page means them. `DOMParser` runs no scripts and loads nothing,
		// which is both safe and the point: what it holds is the markup
		// TRIRIGA sent, with nothing a script did to it afterwards.
		let page;
		try {
			page = new DOMParser().parseFromString(body, "text/html");
		} catch (err) {
			return null;
		}

		const select = page.getElementById("wfInstanceRecordingMode");
		// Served something that is not the settings page, and not by way of a
		// redirect that would have said why. Nothing is claimed either way.
		if (!select || select.tagName !== "SELECT") return null;

		// Only an option the page itself marked counts. `select.value` would
		// hand back the first option where nothing is marked, which is a
		// guess in the clothes of an answer — and a page that sets its
		// selection from a script would give exactly that, a script being
		// what has deliberately not run here.
		const marked = select.querySelector("option[selected]");

		return {
			mode: marked ? marked.value : null,
			options: Array.from(select.options).map((option) => ({
				value: option.value,
				full: (option.textContent || "").replace(/\s+/g, " ").trim(),
			})),
		};
	}

	// ---------------------------------------------------------------- write

	/**
	 * Posts a new mode to the Admin Console's servlet.
	 *
	 * Injected into one frame of the tab, in the isolated world. A fetch from
	 * there carries the page's own origin and its session cookie, which is
	 * all this endpoint asks for, and is not subject to the page's content
	 * security policy.
	 *
	 * Where the tab happens to be showing the Admin Console, the dropdown is
	 * put in step afterwards so the page does not sit there reporting a mode
	 * that is no longer in force. Its value is set directly rather than
	 * through a `change` event, because the page's own handler would arm its
	 * save button and offer to post the very value we have just posted.
	 *
	 * @param {string} base - The application path prefix, from `probeFrame`
	 * @param {string} target - The mode value to set
	 * @returns {Promise<object>} What happened, for the popup to report
	 */
	async function postMode(base, target) {
		const url = `${base}/admin/wf/wf-config-servlet`;
		const body = new URLSearchParams({
			action: "setWFInstanceRecording",
			WF_INSTANCE_SAVE: target,
			// An empty cache-buster, as the page sends it.
			_: "",
		});

		let response;
		try {
			response = await fetch(url, {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				body: body.toString(),
			});
		} catch (err) {
			return { ok: false, reason: "network", message: String(err), url };
		}

		// An account that is not an administrator is turned away by status
		// rather than by an answer, which is worth separating from any other
		// failing status: there is nothing the user can do about it here.
		//
		// Note that this is the answer to the real post, and is only worth
		// reading because of that. Asking the same question in advance does
		// not work: a GET of an inert path in the admin area was tried, on the
		// assumption that a guard over the area would refuse it, and the
		// answers came back the other way round. An administrator got a 403,
		// having reached the application proper, and a non-administrator got a
		// redirect to a page, never having got that far — so the control was
		// dead for exactly the people allowed to use it. How an environment
		// answers for a path it does not serve is its own business, the same
		// lesson `keepAlive.js` carries. Anything put here instead has to ask
		// about a resource that really exists.
		if (response.status === 401 || response.status === 403) {
			return { ok: false, reason: "forbidden", status: response.status, url };
		}

		if (!response.ok) return { ok: false, reason: "http", status: response.status, url };

		// A TRIRIGA that has logged the session out answers the post with a
		// login page rather than an error, and one that will not let this
		// account near the Admin Console can answer with an error page the same
		// way, so the shape of the answer is what says whether this worked.
		let answer;
		try {
			answer = await response.json();
		} catch (err) {
			return { ok: false, reason: "not-json", url };
		}

		const echoed = answer && answer.WF_INSTANCE_SAVE;
		if (echoed !== target) return { ok: false, reason: "refused", echoed, url };

		const select = document.getElementById("wfInstanceRecordingMode");
		if (select && select.tagName === "SELECT") select.value = target;

		return { ok: true, echoed, url };
	}

	// ------------------------------------------------------------- the API

	/**
	 * Whether a URL is one of the TRIRIGA environments this extension knows.
	 *
	 * The patterns are the sites added on the settings page, which is the only
	 * record of which environments are TRIRIGA. Chrome's grants cannot answer
	 * that: a grant of every site would make every tab a TRIRIGA one.
	 *
	 * The grant is still required, just not consulted here. A tab whose origin
	 * has not been allowed reports no URL at all, which fails this the same
	 * way an unrelated site does.
	 *
	 * @param {string} url - The tab's URL
	 * @returns {Promise<boolean>} True when the tab is on an added site
	 */
	async function isTririga(url) {
		let patterns;
		try {
			({ sites: patterns } = await triChromeToolsSettings.read());
		} catch (err) {
			return false;
		}

		return patterns.some((pattern) => {
			const parts = pattern.match(/^(\*|https?|file|ftp):\/\/([^/]+)(\/.*)$/);
			if (!parts) return false;
			const [, scheme, hostPattern, pathPattern] = parts;
			// `*` is escaped along with the rest and put back as `.*`
			// below; leaving it out here would compile the `/*` that ends
			// every match pattern as "zero or more slashes", which matches
			// the host root and nothing under it.
			const escape = (text) => text.replace(/[.+?^${}()|[\]\\*]/g, "\\$&");
			const host =
				hostPattern === "*"
					? "[^/]+"
					: hostPattern.startsWith("*.")
						? `(?:[^/]+\\.)?${escape(hostPattern.slice(2))}`
						: escape(hostPattern);
			const source =
				`^${scheme === "*" ? "https?" : scheme}://${host}` +
				`${escape(pathPattern).replace(/\\\*/g, ".*")}$`;
			try {
				return new RegExp(source).test(url);
			} catch (err) {
				return false;
			}
		});
	}

	/**
	 * Looks at the tab the user is on and works out what can be done there.
	 *
	 * @returns {Promise<object>} `{ found: true, ... }` with where to write,
	 *   whether this account is allowed to, and the mode in force where it
	 *   could be read; or `{ found: false, reason }`
	 */
	async function read() {
		let tab;
		try {
			[tab] = await chrome.tabs.query({ active: true, currentWindow: true });
		} catch (err) {
			return { found: false, reason: "no-tab" };
		}
		if (!tab || typeof tab.id !== "number") return { found: false, reason: "no-tab" };
		const url = tab.url || "";
		if (!(await isTririga(url))) {
			// Without a grant for the tab's origin Chrome hands back no URL at
			// all, so "not on the list" and "cannot see it" arrive here looking
			// the same. Whether there is a URL is what tells them apart, and the
			// panel says something different for each.
			let host = "";
			try {
				host = url === "" ? "" : new URL(url).host;
			} catch (err) {
				host = "";
			}
			return { found: false, reason: "not-tririga", host };
		}

		let frames;
		try {
			frames = await chrome.scripting.executeScript({
				target: { tabId: tab.id, allFrames: true },
				func: probeFrame,
			});
		} catch (err) {
			return { found: false, reason: "no-access", message: String(err) };
		}

		const seen = frames.filter((frame) => frame && frame.result).map((frame) => ({
			frameId: frame.frameId,
			...frame.result,
		}));
		if (!seen.length) return { found: false, reason: "no-access" };

		// The frame showing the Admin Console if the tab has one, because it
		// is the only frame that can say what the mode currently is.
		// Otherwise any frame that knows the application's path prefix.
		const console_ = seen.find((frame) => frame.mode !== null);
		const based = seen.find((frame) => frame.base);
		const chosen = console_ || based || seen[0];
		if (!chosen.base && !(console_ && console_.base)) {
			return { found: false, reason: "no-base", host: chosen.host };
		}

		// The dropdown in front of the user is free and has had the page's own
		// scripts run over it, so it wins. Everywhere else the settings page
		// is fetched for the same two answers.
		const answer =
			console_ ||
			(await askSettingsPage({
				tabId: tab.id,
				frameId: chosen.frameId,
				base: chosen.base,
			}));

		// A refusal is an answer about the account, not about the page, so it
		// carries no mode or options of its own.
		const page = answer && answer.refused ? null : answer;

		const modes =
			page && page.options && page.options.length
				? page.options.map((option) => ({ ...option, label: option.full }))
				: MODES.map((mode) => ({ ...mode }));

		return {
			found: true,
			tabId: tab.id,
			frameId: chosen.frameId,
			base: chosen.base,
			host: chosen.host,
			origin: chosen.origin,
			// True where this account read the settings page, false where
			// TRIRIGA turned it away from it, and null where neither could be
			// established. Only false is worth acting on.
			admin: answer ? !answer.refused : null,
			// Null where neither the page in the tab nor the settings page
			// said which mode is in force. Not a failure: the mode can still
			// be set, it just cannot be reported first.
			mode: page ? page.mode : null,
			modes,
		};
	}

	/**
	 * Runs the settings page read against the environment `read` has found.
	 *
	 * @param {{ tabId: number, frameId: number, base: string }} where - From
	 *   `read`, before it has returned
	 * @returns {Promise<object|null>} `{ mode, options }`, or null
	 */
	async function askSettingsPage(where) {
		let results;
		try {
			results = await chrome.scripting.executeScript({
				target: { tabId: where.tabId, frameIds: [where.frameId] },
				func: probeSettingsPage,
				args: [where.base],
			});
		} catch (err) {
			return null;
		}

		return (results && results[0] && results[0].result) || null;
	}

	/**
	 * Sets the mode on the environment the popup is pointed at.
	 *
	 * @param {{ tabId: number, frameId: number, base: string }} where - From
	 *   `read`
	 * @param {string} target - The mode value to set
	 * @returns {Promise<object>} What happened, for the popup to report
	 */
	async function write(where, target) {
		let results;
		try {
			results = await chrome.scripting.executeScript({
				target: { tabId: where.tabId, frameIds: [where.frameId] },
				func: postMode,
				args: [where.base, target],
			});
		} catch (err) {
			return { ok: false, reason: "lost", message: String(err) };
		}

		const result = results && results[0] && results[0].result;
		return result || { ok: false, reason: "no-result" };
	}

	globalThis.triChromeToolsAdmin = { MODES, modeLabel, isDangerous, isTririga, read, write };
})();
