// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// keepAlive.js

// "Stay signed in": holds a TRIRIGA session open while the switch is on.
//
// TRIRIGA signs you out after the idle timeout in TRIRIGAWEB.properties,
// which on a development environment is long enough to be forgotten about
// and short enough to lose a half-finished workflow to. The switch answers
// that by touching the session every few minutes, so a tab left open while
// you are in another window is still signed in when you come back.
//
// Three decisions are worth knowing about before reading the code.
//
// The switch is not a setting. Every other preference this extension has
// lives in `chrome.storage.sync` and outlives the browser; this one is meant
// to go off again at each sign in, so it lives in `chrome.storage.session`,
// which Chrome empties when the browser closes. Nothing has to remember to
// clear it. It is cleared again when a TRIRIGA tab lands on a login page, and
// again when a check finds the session already gone.
//
// The request is made by the page, not by this worker. A fetch from a service
// worker is a cross-site request as far as cookies are concerned, so a
// `SameSite` session cookie would be left behind and every check would arrive
// signed out. Injecting the fetch into a TRIRIGA tab makes it same-origin, so
// the session cookie goes with it whatever its flags — the same reason
// adminConsole.js posts from the page. It also means the switch only works
// while a TRIRIGA tab is actually open, which is the right meaning for
// "stay signed in" anyway.
//
// The loop runs on an alarm rather than a timer, because neither end of a
// timer survives: MV3 stops this worker as soon as it goes idle, and a timer
// in the page is throttled and then stopped outright when Chrome freezes a
// background tab — which is exactly the tab this feature is for. An alarm
// wakes the worker whatever else is asleep.
//
// Exposed on `globalThis` rather than exported, so the popup can load this
// file as a plain script and share the storage key with the worker.
(() => {
	// How often to touch the session. Timeouts are usually thirty minutes or
	// an hour, so four minutes is well inside even a short one, and fifteen
	// tiny requests an hour is nothing beside a single page load.
	const EVERY_MINUTES = 4;

	// The alarm that drives the loop.
	const ALARM = "triChromeTools.keepAlive";

	// Where the switch lives, one key per environment.
	const PREFIX = "triChromeTools.stay:";

	// Sent by the popup when the switch is flipped. A message is certain to
	// start the service worker if MV3 has stopped it, which it usually has;
	// the storage area below is watched as well, but only to keep the alarm
	// right, because whether a change to it is enough to wake the worker is
	// not something to rest a feature on.
	const POKE = "triChromeTools.keepAlive.changed";

	// The path each check asks for, under the application's own
	// `/html/<language>/<skin>` prefix.
	//
	// Nothing serves it, and that is the point. TRIRIGA's session filter sits
	// in front of everything in the web application, so a request for a path
	// with nothing behind it still passes through the filter — which is what
	// refreshes the session — without reaching anything that could have a
	// side effect. A real endpoint would have to be read as well as counted,
	// and a page would cost a page's worth of work. The cost of this is one
	// line in the access log every four minutes, carrying the name of the
	// extension that asked for it.
	//
	// What comes back is deliberately not used to judge how healthy the
	// session is, beyond the two answers that can only mean one thing. An
	// earlier version read a 404 as proof of being signed in and anything
	// else as proof of the opposite, which was wrong: how an environment
	// answers for a path it does not serve is its own business — a 404, a
	// redirect to a home page, a friendly error page with a 200 — and none of
	// those says anything about the session. All of them went through the
	// filter, which is the only thing this feature actually needs.
	//
	//   a redirect to a login page   signed out
	//   401 / 403                    signed out, said plainly
	//   anything else that answers   the request went through the filter, so
	//                                the session has just been touched
	//
	// The gap left is a login page *forwarded* rather than redirected, which
	// keeps the URL and so looks like any other answer. The switch stays on
	// and goes on asking, which is harmless; it is put back to off by the
	// sign in that follows.
	const PROBE = "triChromeTools-keep-alive.jsp";

	// Path segments that mean a session is starting or ending.
	//
	// Matched against the path only, never the host, so an environment at
	// login.example.com is not taken for a login page. The segment has to be
	// the whole of a name rather than the start of one, because TRIRIGA is
	// perfectly capable of serving a loginHistoryReport.jsp that has nothing
	// to do with signing in, and turning the switch off under someone who is
	// working is worse than turning it off late.
	//
	// Late is all it can be: this only shortens the wait. A sign out the
	// pattern does not recognise is still found by the next check, which sees
	// the session has gone and turns the switch off itself.
	const LOGIN = /(?:^|\/)(?:log(?:in|off|out)|sign(?:in|on|out))(?:\.[a-z0-9]+)?(?:\/|$)/i;

	// --------------------------------------------------- injected into a tab

	/**
	 * Touches the session from inside a TRIRIGA page.
	 *
	 * Runs in the isolated world of whichever frame it is injected into, so
	 * the fetch is same-origin and carries the session cookie. It must be
	 * self-contained: `chrome.scripting` serialises it, so it can close over
	 * nothing in this file.
	 *
	 * @param {string} probe - The inert path to ask for
	 * @param {string} login - `LOGIN.source`, passed in because an injected
	 *   function is serialised and so can close over nothing
	 * @returns {Promise<object|null>} What came back, or null when this frame
	 *   is not on an application page and so cannot say where to ask
	 */
	async function pingSession(probe, login) {
		const match = location.pathname.match(/^(.*?\/html\/[^/]+\/[^/]+)\//);
		if (!match) return null;

		const url = `${location.origin}${match[1]}/${probe}?_=${Date.now()}`;

		let response;
		try {
			response = await fetch(url, {
				method: "GET",
				credentials: "same-origin",
				cache: "no-store",
			});
		} catch (err) {
			return { ok: false, reason: "network", message: String(err) };
		}

		if (response.status === 401 || response.status === 403) {
			return { ok: false, reason: "signed-out", status: response.status };
		}

		// A redirect only means something when it lands on a login page. Sent
		// anywhere else, it is the environment deciding what to do with a path
		// it does not serve, which says nothing either way.
		if (response.redirected) {
			let landed = "";
			try {
				landed = new URL(response.url).pathname;
			} catch (err) {
				landed = "";
			}
			if (new RegExp(login, "i").test(landed)) {
				return { ok: false, reason: "signed-out", status: response.status };
			}
		}

		return { ok: true, status: response.status };
	}

	// ----------------------------------------------------------- the storage

	/**
	 * The storage key for an environment.
	 *
	 * @param {string} origin - Scheme and host, as `location.origin` gives it
	 * @returns {string} Its key in `chrome.storage.session`
	 */
	function key(origin) {
		return `${PREFIX}${origin}`;
	}

	/**
	 * Reads the switch for one environment.
	 *
	 * Never rejects: an unreadable storage area reads as off, which is the
	 * state this feature defaults to anyway.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @returns {Promise<object|null>} `{ on, since, last }`, or null when the
	 *   switch has never been touched for this environment
	 */
	async function read(origin) {
		try {
			const held = await chrome.storage.session.get(key(origin));
			return held[key(origin)] || null;
		} catch (err) {
			console.warn("Trifecta Developer Tools: could not read the stay signed in switch", err);
			return null;
		}
	}

	/**
	 * Reads the switch for every environment it has been set for.
	 *
	 * @returns {Promise<object>} Records by origin
	 */
	async function all() {
		let held;
		try {
			held = await chrome.storage.session.get(null);
		} catch (err) {
			return {};
		}

		const found = {};
		for (const [name, record] of Object.entries(held || {})) {
			if (name.startsWith(PREFIX)) found[name.slice(PREFIX.length)] = record;
		}
		return found;
	}

	/**
	 * Writes the switch for one environment.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @param {object|null} record - What to store, or null to forget it
	 * @returns {Promise<void>}
	 */
	async function store(origin, record) {
		try {
			if (record) await chrome.storage.session.set({ [key(origin)]: record });
			else await chrome.storage.session.remove(key(origin));
		} catch (err) {
			console.error("Trifecta Developer Tools: could not save the stay signed in switch", err);
		}
	}

	/**
	 * Turns the switch on or off for one environment.
	 *
	 * Writes first and tells the worker second, so that a message which never
	 * arrives costs at most a late first check rather than a switch that does
	 * nothing: the state is already stored, and the alarm picks it up.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @param {boolean} on - Whether to hold the session open
	 * @returns {Promise<void>}
	 */
	async function set(origin, on) {
		await store(origin, on ? { on: true, since: Date.now(), last: null } : { on: false, last: null });

		try {
			await chrome.runtime.sendMessage({ action: POKE, origin, on });
		} catch (err) {
			// Nothing listening, or the port closed before the worker
			// answered. Neither loses the switch, only the first check.
		}
	}

	// -------------------------------------------------------------- the loop

	/**
	 * Records what a check found, turning the switch off if the session has
	 * already gone.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @param {object} answer - From `pingSession`, or a reason of our own
	 * @returns {Promise<void>}
	 */
	async function settle(origin, answer) {
		const record = (await read(origin)) || { on: true, since: Date.now() };
		const last = { at: Date.now(), ...answer };

		// Nothing is gained by going on asking a session that has gone.
		if (answer.reason === "signed-out") {
			await store(origin, { on: false, last });
			return;
		}

		await store(origin, { ...record, last });
	}

	/**
	 * Touches one environment's session through a tab that is open on it.
	 *
	 * Every frame is asked, because the frame that knows the application's
	 * path prefix is not always the top one, and tabs are tried in turn so
	 * that one sitting on a page outside the application does not stop the
	 * others being used.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @returns {Promise<void>}
	 */
	async function touch(origin) {
		// The origin decides which tabs are injected into, and it reaches here
		// from two places: a message from the popup, and a record the alarm
		// read out of `storage.session`. Neither is a promise that the origin
		// is still a TRIRIGA one — a site removed on the settings page leaves
		// its switch behind in storage until the browser closes — so the site
		// list decides, the same way `syncContentScripts` and the popup decide.
		//
		// Chrome refuses an injection into an origin the extension holds no
		// grant for, so this is not the only thing in the way. It is what
		// keeps a held grant of every site from turning every stored origin
		// into somewhere this will inject.
		//
		// Nothing is written when the answer is no. Turning the switch off
		// here would destroy state over what may be a transient storage
		// error, and the alarm firing against an origin it then declines to
		// touch costs nothing; the switch goes when the browser does anyway.
		if (!(await triChromeToolsSettings.onSite(`${origin}/`))) {
			return;
		}

		// Firefox finds no tab by a pattern with a port in it, so there the
		// tabs are asked for by host and then kept to the origin's own port:
		// the switch is for one origin, not every port on the host.
		let tabs = [];
		try {
			if (triChromeToolsSettings.PORTLESS_SITES) {
				const { protocol, hostname } = new URL(origin);
				const onHost = await chrome.tabs.query({ url: `${protocol}//${hostname}/*` });
				tabs = onHost.filter((tab) => {
					try {
						return new URL(tab.url).origin === origin;
					} catch (err) {
						return false;
					}
				});
			} else {
				tabs = await chrome.tabs.query({ url: `${origin}/*` });
			}
		} catch (err) {
			tabs = [];
		}

		if (!tabs.length) {
			await settle(origin, { ok: false, reason: "no-tab" });
			return;
		}

		for (const tab of tabs) {
			if (typeof tab.id !== "number") continue;

			let frames;
			try {
				frames = await chrome.scripting.executeScript({
					target: { tabId: tab.id, allFrames: true },
					func: pingSession,
					args: [PROBE, LOGIN.source],
				});
			} catch (err) {
				// A tab Chrome has discarded, or one that navigated away
				// while we were asking. The next tab may still answer.
				continue;
			}

			const answers = (frames || []).map((frame) => frame && frame.result).filter(Boolean);
			const answer = answers.find((one) => one.ok) || answers[0];
			if (answer) {
				await settle(origin, answer);
				return;
			}
		}

		// Tabs are open on the environment, but none of them is on an
		// application page, so none can say where to send the request.
		await settle(origin, { ok: false, reason: "no-page" });
	}

	/**
	 * Touches every environment whose switch is on, and stops the alarm once
	 * none is.
	 *
	 * @returns {Promise<void>}
	 */
	async function tick() {
		const live = Object.entries(await all()).filter(([, record]) => record && record.on);

		if (!live.length) {
			try {
				await chrome.alarms.clear(ALARM);
			} catch (err) {
				/* nothing to do: the next tick clears it instead */
			}
			return;
		}

		await Promise.all(live.map(([origin]) => touch(origin)));
	}

	/**
	 * Starts or stops the alarm to match the switches.
	 *
	 * The alarm is left alone when it already exists, because creating one
	 * under a name that is taken replaces it, which would push the next check
	 * a full period into the future every time anything was written.
	 *
	 * @returns {Promise<void>}
	 */
	async function arm() {
		const wanted = Object.values(await all()).some((record) => record && record.on);

		let existing;
		try {
			existing = await chrome.alarms.get(ALARM);
		} catch (err) {
			return;
		}

		try {
			if (wanted && !existing) {
				await chrome.alarms.create(ALARM, {
					periodInMinutes: EVERY_MINUTES,
					delayInMinutes: EVERY_MINUTES,
				});
			} else if (!wanted && existing) {
				await chrome.alarms.clear(ALARM);
			}
		} catch (err) {
			console.error("Trifecta Developer Tools: could not schedule the session check", err);
		}
	}

	/**
	 * Turns the switch off because a session is starting or ending.
	 *
	 * The record is kept rather than removed so the popup can say why the
	 * switch is off, which is the difference between a feature that defaults
	 * to off and one that looks broken.
	 *
	 * @param {string} origin - Scheme and host of the environment
	 * @returns {Promise<void>}
	 */
	async function forget(origin) {
		const record = await read(origin);
		if (!record) return;
		await store(origin, { on: false, last: { at: Date.now(), ok: false, reason: "new-session" } });
	}

	/**
	 * Registers the worker's listeners.
	 *
	 * Called at the top level of background.js, because MV3 requires every
	 * listener to be registered synchronously on each start of the worker.
	 */
	function install() {
		chrome.alarms.onAlarm.addListener((alarm) => {
			if (!alarm || alarm.name !== ALARM) return;
			tick().catch((err) => {
				console.error("Trifecta Developer Tools: session check failed", err);
			});
		});

		// The popup flipping the switch. Checked straight away rather than at
		// the next alarm, so the panel can say whether it worked instead of
		// leaving the user to wonder for four minutes.
		chrome.runtime.onMessage.addListener((message, sender) => {
			if (!message || message.action !== POKE) return;

			// Only the extension's own pages, and in practice only the popup.
			//
			// The URL is the check that carries the weight: a content script's
			// sender reports the page's own address, so it cannot sit under
			// the extension's origin however the rest of the message is
			// dressed. A web page cannot reach `chrome.runtime` at all without
			// `externally_connectable`, which this extension does not declare,
			// but that is the manifest's doing and this handler should not be
			// the thing resting on it.
			//
			// `sender.tab` narrows it again, to a page that is not itself in a
			// tab. Note what that does and does not mean: an extension page
			// opened in a tab does carry a `tab`, and `options.html` is opened
			// in one. Nothing is turned away today, because the settings page
			// loads neither this file nor the switch — the popup is the only
			// thing that flips it, and a popup is not a tab. Move the switch
			// to the settings page and this is the line to come back to.
			//
			// `touch` vets the origin itself, because the alarm reaches it
			// with no sender at all.
			let own = "";
			try {
				own = chrome.runtime.getURL("");
			} catch (err) {
				own = "";
			}
			if (!sender || sender.tab || own === "" || !String(sender.url || "").startsWith(own)) {
				return;
			}

			arm()
				.then(() => (message.on ? touch(message.origin) : undefined))
				.catch((err) => {
					console.error("Trifecta Developer Tools: session check failed", err);
				});

			// No reply, so the port can close at once.
			return false;
		});

		// Anything else that writes the switch — a second panel, or a sign in
		// seen below — only has to leave the alarm right.
		chrome.storage.session.onChanged.addListener((changes) => {
			const ours = Object.keys(changes || {}).some((name) => name.startsWith(PREFIX));
			if (!ours) return;
			arm().catch((err) => {
				console.error("Trifecta Developer Tools: could not schedule the session check", err);
			});
		});

		// A sign in, or a sign out, puts the switch back to off.
		chrome.tabs.onUpdated.addListener((tabId, info) => {
			if (!info || !info.url) return;
			let url;
			try {
				url = new URL(info.url);
			} catch (err) {
				return;
			}
			if (!LOGIN.test(url.pathname)) return;
			forget(url.origin).catch((err) => {
				console.error("Trifecta Developer Tools: could not reset the switch", err);
			});
		});

		// The worker is stopped whenever it goes idle, so the alarm has to be
		// checked on every start rather than only when the switch is flipped.
		arm().catch(() => {
			/* nothing to do: flipping the switch arms it instead */
		});
	}

	globalThis.triChromeToolsKeepAlive = { EVERY_MINUTES, PROBE, key, read, all, set, install };
})();
