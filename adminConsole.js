// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// adminConsole.js

// The Workflow Agent settings, driven from the extension popup.
//
// Four of them: workflow instance recording, In Memory Smart Object mode,
// and the two workflow thread counts. They share a page in the Admin
// Console, so one request reads the lot.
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
// The other three have no servlet. They post `wfAgentSetting.jsp` back to
// itself as an ordinary form, and that form carries an anti-CSRF field
// whose name is generated per session — so unlike the servlet above, a
// write there has to read the page first. `postAgentSetting` has the
// detail and the wire beside it.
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

	// In Memory Smart Object mode. It sits on the same Admin Console page as
	// the mode above and is written the same way, so the two cards in the
	// popup are one piece of code used twice.
	//
	// Only the fallback, exactly as `MODES` is: where the page can be read,
	// its own options win.
	const IMSO_MODES = Object.freeze([
		{ value: "NORMAL", label: "Normal", full: "NORMAL" },
		{
			value: "DEBUG",
			label: "Debug",
			full: "DEBUG*** NEVER USE IN A PRODUCTION SYSTEM! ***",
			danger: true,
		},
	]);

	// What each of the three settings on `wfAgentSetting.jsp` posts, read off
	// the wire. The page carries one form per setting, and each sends three
	// things of its own: the control's value, an `…Action` flag the page's
	// own script raises when the control is touched, and the Save button's
	// name and value.
	//
	// `action` is `save` with `Action` on the end for all three, and it is
	// still written out rather than derived. These are wire constants; a
	// reader should be able to match them against a request without first
	// working out a rule.
	const SETTINGS = Object.freeze({
		imso: Object.freeze({
			field: "debugIMSOMode",
			action: "saveInMemorySmartObjectModeAction",
			save: "saveInMemorySmartObjectMode",
		}),
		threads: Object.freeze({
			field: "wfMaxThreads",
			action: "saveWfMaxThreadsAction",
			save: "saveWfMaxThreads",
		}),
		perUser: Object.freeze({
			field: "wfMaxActivePerUser",
			action: "saveWfMaxActivePerUserAction",
			save: "saveWfMaxActivePerUser",
		}),
	});

	// Every name the page uses for a setting of its own, this page's one
	// dropdown with a servlet behind it included.
	//
	// A write sends its own three and the anti-CSRF field, and nothing else.
	// Sending more is not harmless: where the controls share a form rather
	// than having one each, echoing the hidden fields back hands the page
	// every other setting's `…Action` flag as well, and it takes that as an
	// instruction to save those too — with no value behind them, because the
	// post carries only the one being changed. That is how saving one
	// setting came to write -1 into the thread counts.
	const OURS = Object.freeze([
		"wfInstanceRecordingMode",
		...Object.values(SETTINGS).flatMap((one) => [one.field, one.action, one.save]),
	]);

	const SHORT = new Map(
		[...MODES, ...IMSO_MODES].map((mode) => [mode.value, mode.label]),
	);

	// Where the classic application lives on a stock English install.
	//
	// The prefix is normally read off the page, because the language and the
	// skin are both segments of it. Some pages cannot say, though: the app
	// shell at `/app/tririga/` is one, and it is where most of the day is
	// spent. This is what those fall back to, and it is taken on trust: `read`
	// hands it straight to the card, and a write can go out through it.
	//
	// On an environment with another language or skin it is the wrong path,
	// and the write aimed through it fails and says so. That is the trade
	// `read` takes deliberately, and the reasoning is with it: a write that
	// fails loudly costs less than withholding the control altogether on a
	// page the user is entitled to use.
	const FALLBACK_BASE = "/html/en/default";

	/**
	 * Runs a promise with a deadline.
	 *
	 * `chrome.scripting.executeScript` with `allFrames` waits for every frame
	 * in the tab to answer, and on the app shell there is always a frame that
	 * never will: one mid-navigation, or one being replaced as the call
	 * arrives. The promise then neither resolves nor rejects, `read` never
	 * returns, and the popup draws its masthead and nothing else — no card,
	 * no note, not even an error, because nothing failed. It just stopped.
	 *
	 * Nothing here is worth waiting on indefinitely. Everything this file
	 * asks for has a sensible answer for "did not arrive in time", and that
	 * answer is better than a panel frozen half-drawn.
	 *
	 * @param {Promise} work - What to wait for
	 * @param {number} ms - How long to wait
	 * @param {*} instead - What to resolve with if it does not arrive
	 * @returns {Promise<*>} The work's result, or `instead`
	 */
	function withDeadline(work, ms, instead) {
		// A race that is over owes the loser nothing, but an uncleared timer
		// keeps the popup and the worker awake until it fires anyway — up to
		// the twenty seconds a write allows itself.
		let timer;
		return Promise.race([
			work,
			new Promise((resolve) => {
				timer = setTimeout(() => resolve(instead), ms);
			}),
		]).finally(() => clearTimeout(timer));
	}

	/**
	 * The short label for a mode.
	 *
	 * @param {{ value: string, label?: string }} mode - Ours or the page's
	 * @returns {string} The short label, or the page's own where unknown
	 */
	function modeLabel(mode) {
		return SHORT.get(mode.value) || mode.label || mode.value;
	}

	// What makes a mode worth warning about is read out of the page's own
	// text where there is any: TRIRIGA already shouts about the dangerous one
	// in the option's label, so matching on that keeps the warning correct if
	// IBM ever flags another.
	const DANGEROUS = /never use .{0,40}production/i;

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

	// What an environment last said, for as long as this browser session
	// lasts. `chrome.storage.session` is held in memory and goes when Chrome
	// does, which is the "once per browser session" this was asked for.
	//
	// It is never trusted on its own. The panel draws from it so the card is
	// filled the moment it appears, and the request still goes out and
	// corrects it. That is what makes it safe to keep a refusal here: a stale
	// one on its own would hide the control from somebody entitled to use it,
	// which is a bug this extension has already shipped once.
	const LAST_PREFIX = "triChromeTools.wfMode:";

	/**
	 * What this environment last answered, this browser session.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @returns {Promise<object|null>} The last answer, or null
	 */
	async function readLast(origin) {
		try {
			const held = await chrome.storage.session.get(`${LAST_PREFIX}${origin}`);
			return held[`${LAST_PREFIX}${origin}`] || null;
		} catch (err) {
			return null;
		}
	}

	/**
	 * Remembers what an environment answered until Chrome closes.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @param {object} answer - As `probeSettingsPage` reported it
	 * @returns {Promise<void>}
	 */
	async function writeLast(origin, answer) {
		try {
			// Merged rather than replaced: a write confirms one setting and
			// says nothing about the other three, and overwriting the lot
			// would empty the card beside it on the next panel.
			//
			// A refusal is the exception. It is a verdict on the whole group
			// rather than on one setting, so an answer that is not one clears
			// it — merged blindly, the first refusal of a session would
			// outlive the sign-in that fixed it and keep the group hidden
			// from an account entitled to it.
			const held = await readLast(origin);
			const next = { ...(held || {}), ...answer };
			if (!answer.refused) delete next.refused;
			await chrome.storage.session.set({ [`${LAST_PREFIX}${origin}`]: next });
		} catch (err) {
			// Nothing to do: the next popup asks again.
		}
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

		// Both readers are defined in here rather than beside the other
		// helpers because this function is serialised and injected: it
		// cannot reach anything in the file around it.
		const readSelect = (id) => {
			const select = document.getElementById(id);
			if (!select || select.tagName !== "SELECT") return null;
			// The option the server marked, not the one on show. A choice
			// made on the Admin Console and not saved is still only a
			// choice, and reading it as the mode in force would have the
			// panel report an environment as safe on the strength of
			// somebody having selected `Normal` and walked away.
			const marked = select.querySelector("option[selected]");
			return {
				mode: marked ? marked.value : null,
				options: Array.from(select.options).map((option) => ({
					value: option.value,
					full: (option.textContent || "").replace(/\s+/g, " ").trim(),
				})),
			};
		};

		// The attribute, for the reason above: `value` is whatever has been
		// typed into the box since the page arrived.
		const readNumber = (id) => {
			const input = document.getElementById(id);
			if (!input || input.tagName !== "INPUT") return null;
			return { mode: input.getAttribute("value"), options: null };
		};

		return {
			host: location.host,
			// Scheme and host together, which is what the popup needs to
			// scope the stay signed in switch and what the worker needs to
			// find a tab on this environment later.
			origin: location.origin,
			base: match ? match[1] : null,
			// Null on every page but the Admin Console, which is the only
			// one carrying the controls.
			wf: readSelect("wfInstanceRecordingMode"),
			imso: readSelect("debugIMSOMode"),
			threads: readNumber("wfMaxThreads"),
			perUser: readNumber("wfMaxActivePerUser"),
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
	 * @param {string} origin - The environment the panel named. Anywhere
	 *   else, nothing is sent.
	 * @returns {Promise<object|null>} `{ mode, options }` where the page was
	 *   read, with a null mode if it did not say which is in force;
	 *   `{ refused: true }` where the account was turned away; or null where
	 *   neither could be established
	 */
	async function probeSettingsPage(base, origin) {
		// Injected into every frame, and every frame but the top one stops
		// here. Naming a frame to inject into needs its id, and an id read a
		// moment earlier is a promise this page does not keep: the app shell
		// builds and discards frames continuously, so by the time the second
		// call goes out the id can be gone — frame 0 included, which is how
		// `Frame with ID 0 was removed` came to be the reason the control
		// vanished. Asking every frame and letting the right one answer needs
		// no id at all.
		if (window !== window.top) return null;

		// The tab can navigate between the panel's read and this probe. What
		// comes back is stored against the environment the panel named and
		// decides the colour of its mark, so reading someone else's page
		// here is worse than not reading one at all.
		if (location.origin !== origin) return null;

		// TRIRIGA's own name for the page it sends an account to when it will
		// not let it in. Matched as a whole path segment, and only to decide
		// between a refusal and not knowing, so a release that renames it
		// costs the verdict rather than getting it backwards.
		const UNAUTHORISED = /(?:^|\/)unauthori[sz]ed(?:\.[a-z0-9]+)?(?:\/|$)/i;

		let response;
		try {
			response = await fetch(new URL(`${base}/admin/wfAgentSetting.jsp`, location.origin).href, {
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

		// Defined in here for the same reason as in `probeFrame`: this
		// function is injected, so it cannot reach the file around it.
		//
		// Only an option the page itself marked counts. `select.value` would
		// hand back the first option where nothing is marked, which is a
		// guess in the clothes of an answer — and a page that sets its
		// selection from a script would give exactly that, a script being
		// what has deliberately not run here.
		const readSelect = (id) => {
			const select = page.getElementById(id);
			if (!select || select.tagName !== "SELECT") return null;
			const marked = select.querySelector("option[selected]");
			return {
				mode: marked ? marked.value : null,
				options: Array.from(select.options).map((option) => ({
					value: option.value,
					full: (option.textContent || "").replace(/\s+/g, " ").trim(),
				})),
			};
		};

		// The attribute rather than the property, for the same reason: it is
		// the value TRIRIGA sent, before a script of its own could touch it.
		const readNumber = (id) => {
			const input = page.getElementById(id);
			if (!input || input.tagName !== "INPUT") return null;
			return { mode: input.getAttribute("value"), options: null };
		};

		const wf = readSelect("wfInstanceRecordingMode");

		// Served something that is not the settings page, and not by way of a
		// redirect that would have said why. Nothing is claimed either way.
		// Judged on the workflow dropdown alone, because it is the one
		// control this page has carried on every release the extension has
		// met; a release that drops one of the others should cost that card
		// rather than the lot.
		if (!wf) return null;

		return {
			wf,
			imso: readSelect("debugIMSOMode"),
			threads: readNumber("wfMaxThreads"),
			perUser: readNumber("wfMaxActivePerUser"),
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
	 * @param {string} origin - The environment the panel named. Anywhere
	 *   else, nothing is sent.
	 * @returns {Promise<object>} What happened, for the popup to report
	 */
	async function postMode(base, target, origin) {
		// Every frame but the top one stands down, for the reason given on
		// `probeSettingsPage`: a frame named by id may be gone by the time
		// the call reaches it, and a write that never ran is worse than one
		// that did.
		if (window !== window.top) return null;

		// The tab can navigate between the panel's read and this write, and
		// `base` is a path, so the post would resolve against whatever
		// document is here now — a session timeout redirecting to a sign-in
		// host is enough. The panel named one environment, and this is not
		// it.
		if (location.origin !== origin) return { ok: false, reason: "lost", url: "" };

		// Resolved against the origin rather than left relative: a page can
		// carry a `<base href>`, and `fetch` honours it, which would hand a
		// root-relative path to another host while `location` still says
		// this one. `.href` because a URL object is not structured-cloneable
		// and `url` goes back to the popup.
		const url = new URL(`${base}/admin/wf/wf-config-servlet`, location.origin).href;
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
				// `manual` rather than `error`: the body is still never
				// re-sent anywhere, and a redirect is TRIRIGA's own way of
				// saying the session has gone or the account is not an
				// administrator. `error` rejected on all of them, and the
				// panel then blamed the network.
				redirect: "manual",
			});
		} catch (err) {
			return { ok: false, reason: "network", message: String(err), url };
		}

		// A redirect, not followed: an opaque response carries status 0 and
		// no body, so it has to be read before anything that looks at either.
		// This is what a timed-out session and an account without the rights
		// both look like here, and `not-json` is the line the panel has for
		// that pair.
		if (response.type === "opaqueredirect") {
			return { ok: false, reason: "not-json", url };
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

		return { ok: true, echoed, url };
	}

	/**
	 * Posts one of the settings that `wfAgentSetting.jsp` writes itself.
	 *
	 * Unlike workflow instance recording, these three have no servlet behind
	 * them: the page posts back to itself as an ordinary form, and it carries
	 * an anti-CSRF field whose *name* is generated per session. That name
	 * cannot be known in advance, so the page is fetched first and the field
	 * read off it, and the post follows carrying it.
	 *
	 * The extra fetch is not a cost worth avoiding. It is one request on a
	 * deliberate click, it means the token is current rather than however old
	 * the panel is, and the answer to the post is the page again — which is
	 * how the write confirms itself, there being no JSON here to echo
	 * anything back.
	 *
	 * The wire, for the record:
	 *
	 *   POST <base>/admin/wfAgentSetting.jsp
	 *   Content-Type: application/x-www-form-urlencoded
	 *   <token>=<value>&wfMaxThreads=100
	 *     &saveWfMaxThreadsAction=1&saveWfMaxThreads=Save
	 *   -> 200, the settings page again, showing what it now holds
	 *
	 * @param {string} base - The application path prefix, from `probeFrame`
	 * @param {{ field: string, action: string, save: string }} setting - One
	 *   of `SETTINGS`
	 * @param {string} target - The value to set
	 * @param {string[]} ours - `OURS`: the names this page uses for its own
	 *   settings, which are the ones a write must not echo back
	 * @param {string} origin - The environment the panel named. Anywhere
	 *   else, nothing is sent.
	 * @returns {Promise<object>} What happened, for the popup to report
	 */
	async function postAgentSetting(base, setting, target, ours, origin) {
		// Every frame but the top one stands down, for the reason given on
		// `probeSettingsPage`.
		if (window !== window.top) return null;

		// The tab can navigate between the panel's read and this write, and
		// `base` is a path, so the post would resolve against whatever
		// document is here now — a session timeout redirecting to a sign-in
		// host is enough. The panel named one environment, and this is not
		// it.
		if (location.origin !== origin) return { ok: false, reason: "lost", url: "" };

		// Resolved against the origin, for the reason given on `postMode`.
		const url = new URL(`${base}/admin/wfAgentSetting.jsp`, location.origin).href;

		/**
		 * Fetches the page and parses it.
		 *
		 * @param {object} init - Anything to add to the request
		 * @returns {Promise<object>} `{ page }`, or a failure for the popup
		 */
		const load = async (init) => {
			let response;
			try {
				response = await fetch(url, {
					credentials: "same-origin",
					cache: "no-store",
					signal: AbortSignal.timeout(8000),
					...init,
				});
			} catch (err) {
				return { ok: false, reason: "network", message: String(err), url };
			}

			// A redirect the POST did not follow. The settings page is
			// where this ends up when the session has gone mid-write, and
			// `no-control` is the line for a page that came back without
			// the setting on it — which is what a login page is.
			if (response.type === "opaqueredirect") {
				return { ok: false, reason: "no-control", url };
			}

			// An account that is not an administrator is turned away by
			// status rather than by an answer, which is worth separating
			// from any other failing status: there is nothing the user can
			// do about it here.
			if (response.status === 401 || response.status === 403) {
				return { ok: false, reason: "forbidden", status: response.status, url };
			}
			if (!response.ok) return { ok: false, reason: "http", status: response.status, url };

			try {
				const body = await response.text();
				// `DOMParser` runs no scripts and loads nothing, so what it
				// holds is the markup TRIRIGA sent and nothing a script did
				// to it afterwards.
				return { ok: true, page: new DOMParser().parseFromString(body, "text/html") };
			} catch (err) {
				return { ok: false, reason: "no-control", url };
			}
		};

		/**
		 * What the page says this setting now holds.
		 *
		 * @param {Document} page - The parsed settings page
		 * @returns {string|null} The value, or null where the control is gone
		 */
		const current = (page) => {
			const control = page.getElementById(setting.field);
			if (!control) return null;
			if (control.tagName === "SELECT") {
				const marked = control.querySelector("option[selected]");
				return marked ? marked.value : null;
			}
			return control.getAttribute("value");
		};

		const before = await load({ method: "GET" });
		if (!before.ok) return before;

		const control = before.page.getElementById(setting.field);
		// The page came back without the control on it, which is what a login
		// page or an error page looks like from here.
		if (!control) return { ok: false, reason: "no-control", url };

		// The anti-CSRF field, found by elimination: it is the hidden field
		// that is not one of the page's own setting controls. Its name is
		// generated per session, so there is nothing else to recognise it by.
		//
		// Scoped to the control's form where there is one, and to the page
		// where there is not — some releases wrap the lot in a single form,
		// and a token that cannot be found is a write that cannot land.
		const skip = new Set(ours);
		const strangers = [
			...(control.closest("form") || before.page).querySelectorAll(
				'input[type="hidden"][name]',
			),
		].filter((hidden) => !skip.has(hidden.name));

		// One stranger is the token. More than one is a page this does not
		// understand, and sending the lot is exactly how the thread counts
		// came to be -1: anything here the browser's own save would not have
		// sent can be read by the page as another instruction. Better to
		// write nothing and say so.
		if (strangers.length > 1) return { ok: false, reason: "token", url };

		const body = new URLSearchParams();
		// None at all is a page with no token to send, which posts as the
		// browser would and is refused by TRIRIGA if it was wanted.
		for (const token of strangers) body.set(token.name, token.value);

		body.set(setting.field, target);
		// The flag the page's own script raises when the control is touched,
		// and the Save button's name and value. Together they are what tells
		// the page which of its settings to write.
		body.set(setting.action, "1");
		body.set(setting.save, "Save");

		const after = await load({
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: body.toString(),
			// `manual` rather than `error`, for the reason given on
			// `postMode`: the body is never re-sent anywhere, and a redirect
			// still has to be read as a redirect.
			redirect: "manual",
		});
		if (!after.ok) return after;

		// The answer is the settings page again, so the write confirms itself
		// the only way it can here: by saying what the page now holds.
		const echoed = current(after.page);
		if (echoed === null) return { ok: false, reason: "no-control", url };
		if (echoed !== target) return { ok: false, reason: "refused", echoed, url };

		return { ok: true, echoed, url };
	}

	/**
	 * Puts the Admin Console's own control in step with a value just written.
	 *
	 * Injected into every frame, because the Admin Console is often in a
	 * child frame and this is the one thing that has to happen where the
	 * control is. A frame without one does nothing, so it is harmless
	 * everywhere else.
	 *
	 * Its value is set directly rather than through a `change` event, because
	 * the page's own handler would arm its save button and offer to post the
	 * very value we have just posted.
	 *
	 * @param {string} id - The control's id on the page
	 * @param {string} target - The value that was written
	 * @param {string} origin - The environment the panel named. Anywhere
	 *   else, nothing is sent.
	 * @returns {void}
	 */
	function syncControl(id, target, origin) {
		// The write landed on the environment the panel named; by now the tab
		// may be somewhere else, and another page's field of the same id is
		// none of our business.
		if (location.origin !== origin) return;

		const control = document.getElementById(id);
		if (!control) return;

		if (control.tagName === "SELECT") {
			control.value = target;
			// The marked option as well as the showing one, because that is
			// what `probeFrame` reads back: left alone, a tab sitting on the
			// Admin Console would go on reporting the mode this write has
			// just replaced.
			for (const option of control.options) {
				option.toggleAttribute("selected", option.value === target);
			}
			return;
		}

		if (control.tagName === "INPUT") {
			control.value = target;
			control.setAttribute("value", target);
		}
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
	 * @returns {Promise<object>} `{ found: true, ... }` with the host, where to
	 *   write, whether this account is allowed to, and the mode in force where
	 *   it could be read; or `{ found: false, reason }`, with the host where
	 *   there was one to read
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

		// The tab's own address, which is steadier than anything the page can
		// say: every frame below is something it may be in the middle of
		// replacing.
		let origin = "";
		let host = "";
		try {
			({ origin, host } = new URL(url));
		} catch (err) {
			return { found: false, reason: "no-tab" };
		}

		// The mode costs a request, and that request needs only the prefix,
		// which the pages wrote as they loaded. Where one is remembered, ask
		// now so the survey below runs beside the request instead of in front
		// of it. On the app shell the survey spends its whole deadline, which
		// put most of the panel's wait ahead of the asking rather than beside
		// it. The answer is wanted even on the Admin Console page: its own
		// controls fill the cards first, but that page saves workflow logging
		// with an XHR and never reloads, so what it shows can be a save
		// behind.
		const remembered = await triChromeToolsSettings.readBase(origin);
		const asked = remembered
			? {
					base: remembered,
					answer: askSettingsPage({ tabId: tab.id, base: remembered }),
				}
			: null;

		// Nothing below is allowed to keep the panel waiting. This function
		// answers from what is already known — the tab's address, what the
		// pages wrote as they loaded, and a survey that is given a moment and
		// no more — so the card is on screen immediately. The mode in force
		// costs a request, so it is `readMode`'s business and arrives after.
		let frames = [];
		try {
			frames = await withDeadline(
				chrome.scripting.executeScript({
					target: { tabId: tab.id, allFrames: true },
					func: probeFrame,
				}),
				// A survey that is only confirming a prefix we already have
				// gets a glance; one the card depends on gets a wait.
				remembered ? 150 : 600,
				[],
			);
		} catch (err) {
			frames = [];
		}

		// Only frames the environment itself served are any use. An
		// `about:blank` or sandboxed frame — and the app shell builds those —
		// reports an origin of "null", and nothing root-relative resolves
		// from inside one.
		const served = (frames || [])
			.filter((frame) => frame && frame.result)
			.map((frame) => frame.result)
			.filter((frame) => /^https?:\/\//.test(frame.origin || ""));

		// The frame showing the Admin Console, if the tab has one: the only
		// frame carrying the settings, and so the only one that can fill the
		// cards before the request lands. What it holds is a first draw
		// rather than an answer — the page's own Save of workflow logging is
		// an XHR that never reloads it — so `readMode` corrects it either
		// way. Any one of the four controls is enough to recognise it by.
		const console_ = served.find(
			(frame) => frame.wf || frame.imso || frame.threads || frame.perUser,
		);
		const based = served.find((frame) => frame.base);

		// Vetted here rather than trusted: this came out of a frame's own
		// `location.pathname`, and a frame can be sitting on a path that
		// walks off the origin. `writeBase` refuses one too, but this value
		// is used below without going back through storage, so the check has
		// to happen on the value itself.
		const seenPrefix = triChromeToolsSettings.onOrigin(
			origin,
			(console_ && console_.base) || (based && based.base) || null,
		);
		if (seenPrefix) await triChromeToolsSettings.writeBase(origin, seenPrefix);

		// What this survey saw, what the pages wrote, or the stock prefix. The
		// last of those is a guess, and it is still better than no card: a
		// wrong prefix costs a write that fails and says so, where no card at
		// all costs the user the control on a page they are entitled to use.
		const base = seenPrefix || remembered || FALLBACK_BASE;

		return {
			found: true,
			tabId: tab.id,
			base,
			host,
			origin,
			// Filled here only where the tab is showing the Admin Console,
			// and only as a first draw: `readMode` replaces them whatever
			// the page says. Each is `{ mode, options }` or null.
			wf: console_ ? console_.wf : null,
			imso: console_ ? console_.imso : null,
			threads: console_ ? console_.threads : null,
			perUser: console_ ? console_.perUser : null,
			// The request fired above, where it went out under the prefix we
			// have settled on. `readMode` waits on this rather than asking
			// again.
			pending: asked && asked.base === base ? asked.answer : null,
			// What this environment said last time the panel was open, so the
			// cards can be filled before the request lands.
			cached: await readLast(origin),
		};
	}

	/**
	 * Asks the environment which mode is in force, and whether this account
	 * is allowed near it at all.
	 *
	 * Separate from `read` because it costs a request, and the panel is drawn
	 * before it is called. Waiting on this to draw the card is what left the
	 * popup showing nothing but its own masthead for seconds at a time.
	 *
	 * `read` starts that request itself wherever it already knows the prefix,
	 * so this usually waits only on an answer that is already on its way.
	 *
	 * @param {{ tabId: number, base: string }} where - From `read`
	 * @returns {Promise<object|null>} `{ mode, options }` where the settings
	 *   page was read, `{ refused: true }` where the account was turned away,
	 *   or null where neither could be established
	 */
	async function readMode(where) {
		const answered = where.pending ? await where.pending : await askSettingsPage(where);
		if (answered) await writeLast(where.origin, answered);
		return answered;
	}

	/**
	 * Runs the settings page read against the environment `read` has found.
	 *
	 * @param {{ tabId: number, base: string }} where - The tab, and the
	 *   prefix to ask under
	 * @returns {Promise<object|null>} `{ mode, options }`, or null
	 */
	async function askSettingsPage(where) {
		let results;
		try {
			// The injected fetch gives up after four seconds of its own, so
			// this only has to outlast that.
			results = await withDeadline(
				chrome.scripting.executeScript({
					target: { tabId: where.tabId, allFrames: true },
					func: probeSettingsPage,
					args: [where.base, where.origin],
				}),
				5000,
				[],
			);
		} catch (err) {
			return null;
		}

		// One frame answered and the rest stood down, so the first answer
		// there is is the answer.
		const answered = (results || []).find((frame) => frame && frame.result);
		return answered ? answered.result : null;
	}

	/**
	 * Sets one of the four settings on the environment the popup is pointed
	 * at.
	 *
	 * Workflow instance recording has a servlet of its own and answers in
	 * JSON; the other three are written by posting the settings page back to
	 * itself. That is the whole of the difference, and it is why the poster
	 * is chosen here rather than in the popup, which should not have to know.
	 *
	 * @param {{ tabId: number, base: string }} where - From `read`
	 * @param {string} key - `wf`, `imso`, `threads` or `perUser`
	 * @param {string} target - The value to set
	 * @returns {Promise<object>} What happened, for the popup to report
	 */
	async function write(where, key, target) {
		const onServlet = key === "wf";
		const id = onServlet ? "wfInstanceRecordingMode" : SETTINGS[key].field;

		let results;
		try {
			results = await withDeadline(
				chrome.scripting.executeScript({
					target: { tabId: where.tabId, allFrames: true },
					func: onServlet ? postMode : postAgentSetting,
					args: onServlet
						? [where.base, target, where.origin]
						: [where.base, SETTINGS[key], target, OURS, where.origin],
				}),
				// The page-posted ones fetch before they post, and each
				// request has eight seconds of its own.
				onServlet ? 8000 : 20000,
				[],
			);
		} catch (err) {
			return { ok: false, reason: "lost", message: String(err) };
		}

		const answered = (results || []).find((frame) => frame && frame.result);
		const result = answered ? answered.result : null;
		// No frame answered: the top frame, which is the one that posts, was
		// mid-navigation. Nothing was written, and trying again works.
		if (!result) return { ok: false, reason: "no-result" };

		if (result.ok) {
			try {
				await withDeadline(
					chrome.scripting.executeScript({
						target: { tabId: where.tabId, allFrames: true },
						func: syncControl,
						args: [id, target, where.origin],
					}),
					2000,
					[],
				);
			} catch (err) {
				// The value is written; a page left showing the old one is
				// worth a shrug, not a failure.
			}
			// The environment echoed this back, so it is newer than anything
			// the settings page could tell us.
			await writeLast(where.origin, {
				[key]: { mode: result.echoed, options: null },
			});
		}

		return result;
	}

	globalThis.triChromeToolsAdmin = {
		MODES,
		IMSO_MODES,
		modeLabel,
		isDangerous,
		isTririga,
		read,
		readMode,
		write,
	};
})();
