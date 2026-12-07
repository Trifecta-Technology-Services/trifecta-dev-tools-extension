// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// popup.js

// The panel under the toolbar icon. It says what the extension is, opens the
// settings, and carries the two controls that belong to the TRIRIGA tab behind
// it rather than to this browser's stored settings.
//
// It deliberately shows no *setting* values. The settings have already been
// read by the time a page loads, so anything repeated here would be a second
// place to keep correct. These two are the other way round, in opposite
// directions. Workflow logging belongs to the environment itself, so it is
// read fresh every time the panel opens and written straight there. Stay
// signed in belongs to this browser session only and is meant to be off again
// at the next sign in, so it is never stored past the session either.
(() => {
	const admin = globalThis.triChromeToolsAdmin;
	const keep = globalThis.triChromeToolsKeepAlive;
	const settings = globalThis.triChromeToolsSettings;

	const note = document.getElementById("note");
	const noteTitle = document.getElementById("note-title");
	const noteBody = document.getElementById("note-body");

	const stay = document.getElementById("stay");
	const stayOn = document.getElementById("stay-on");
	const stayStatus = document.getElementById("stay-status");

	const urlLine = document.getElementById("url");
	const urlState = document.getElementById("url-state");
	const urlText = document.getElementById("url-text");

	// The admin-only controls, as the markup marks them, and the line that
	// stands in for them. Read out of the page rather than listed here, so a
	// second one of them is a class in `popup.html` and no change to this
	// script.
	const adminOnly = document.querySelectorAll(".admin-only");
	const adminNote = document.getElementById("admin-note");

	// The environment the panel is pointed at, which is what scopes the stay
	// signed in switch: it is per environment, so being signed in to dev for
	// the afternoon says nothing about test.
	let origin = null;

	// Where to write: the tab, and the application path prefix under it.
	// Shared by all four cards, because every setting is written through the
	// same tab and read from the same page.
	let where = null;

	// True until the environment itself has answered. Nothing the cards hold
	// can be read as it being safe while this stands, and it starts out true
	// on purpose: the first paint happens before the request lands, from a
	// tab's own controls that can be a save behind. So a paint may put the
	// red mark on at any point, and only an answer can take it off again.
	let unconfirmed = true;

	// Why a write did not land, in the panel's words.
	const FAILURES = Object.freeze({
		network: "The environment could not be reached.",
		// Both reasons answer the same way, and the panel cannot tell them
		// apart, so it says so rather than guessing at one.
		"not-json":
			"TRIRIGA sent back a page rather than an answer, so either the session has timed out or this account has no admin rights here.",
		"no-control":
			"TRIRIGA sent back a page without the setting on it, so either the session has timed out or this account has no admin rights here.",
		// Only ever a settings page this code does not recognise. Saying so
		// is better than a write that might land on the wrong setting.
		token: "The settings page is not the shape this expects, so nothing was sent.",
		lost: "The page navigated while saving.",
		"no-result": "The page was busy loading. Try again.",
	});

	// What the line under the switch says, by what the last check found. Only
	// the ones worth noticing carry a tone: waiting for a tab to be open is
	// not a problem, it is just nothing happening yet.
	const STAY_LINES = Object.freeze({
		"signed-out": { text: "Turned off: the session had already ended." },
		"new-session": { text: "Off again for this sign in." },
		"no-tab": { text: "Waiting for a tab to be open on this environment." },
		"no-page": { text: "Waiting for a TRIRIGA application page." },
		network: { text: "The environment could not be reached.", tone: "bad" },
	});

	/**
	 * Makes Chrome re-measure the panel.
	 *
	 * Chrome sizes a popup when it first paints and does not reliably notice
	 * content that arrives afterwards. Everything this panel shows arrives
	 * after a promise — the tab, the stored prefix, the mode — so all of it
	 * lands after that first paint, and the card could sit in the document
	 * unpainted until something else forced a re-measure. Focusing another
	 * application and coming back does it, which is not a thing any user
	 * should have to discover.
	 *
	 * Writing a height the window has to honour is that something, on
	 * purpose. The height is read before it is written so the browser cannot
	 * fold the two into one frame and skip the layout.
	 *
	 * @returns {void}
	 */
	function remeasure() {
		// The floor comes off first. With one in place `scrollHeight` cannot
		// report anything smaller than the last height written, so the panel
		// could only ever grow: clearing the status line left the empty
		// line's height behind at the bottom.
		document.body.style.minHeight = "";
		const height = document.body.scrollHeight;
		document.body.style.minHeight = `${height}px`;
	}

	/**
	 * Makes the function that writes the line under one control.
	 *
	 * @param {HTMLElement} element - The `p.status` to write into
	 * @returns {function(string, string=): void} Takes the text, and "ok" or
	 *   "bad" for the colour
	 */
	function liner(element) {
		return (text, tone) => {
			element.textContent = text;
			element.className = tone ? `status is-${tone}` : "status";
			element.hidden = !text;
			remeasure();
		};
	}

	const sayStay = liner(stayStatus);

	/**
	 * The time of day a check happened, for the line under the switch.
	 *
	 * @param {number} at - Epoch milliseconds
	 * @returns {string} The local time, or a vaguer phrase if it will not read
	 */
	function clock(at) {
		try {
			return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
		} catch (err) {
			return "just now";
		}
	}

	/**
	 * Matches the switch and its line to the state the worker has recorded.
	 *
	 * @param {object|null} state - From `keep.read`, or an `onChanged` value
	 */
	function showStay(state) {
		stayOn.checked = Boolean(state && state.on);

		const last = state && state.last;
		const line = last && STAY_LINES[last.reason];
		if (line) {
			sayStay(line.text, line.tone);
			return;
		}
		if (!state || !state.on) {
			sayStay("");
			return;
		}
		if (!last) {
			sayStay("Checking…");
			return;
		}
		if (last.ok) {
			sayStay(`Held open. Last checked ${clock(last.at)}.`);
			return;
		}
		sayStay("The last check did not land.", "bad");
	}

	/**
	 * Turns a failed write into something worth reading.
	 *
	 * @param {object} wrote - What `admin.write` returned
	 * @param {object[]} modes - What this card offers, for naming a value
	 * @returns {string} The line to show
	 */
	function failure(wrote, modes) {
		if (wrote.reason === "http") {
			return `TRIRIGA answered ${wrote.status}, so nothing was changed.`;
		}
		if (wrote.reason === "refused") {
			const kept = modes.find((one) => one.value === wrote.echoed);
			return `TRIRIGA kept ${kept ? admin.modeLabel(kept) : wrote.echoed || "what it had"}.`;
		}
		return FAILURES[wrote.reason] || "The value could not be changed.";
	}

	/** Opens the settings in a new tab, and closes the panel behind it. */
	function openSettings() {
		// `options_ui.open_in_tab` is set, so this lands in a new tab rather
		// than the cramped overlay Chrome uses otherwise.
		chrome.runtime.openOptionsPage();
		// The panel is closed by hand: Chrome leaves it open over the old tab
		// while the settings tab opens behind it.
		window.close();
	}

	/**
	 * A `Settings` link for the middle of a sentence.
	 *
	 * A button rather than an anchor, because the settings page has no address
	 * this panel can put in an `href`: `openOptionsPage` is what knows where
	 * it lives. The stylesheet dresses it as the link it reads as.
	 *
	 * @returns {HTMLButtonElement} The link, listener attached
	 */
	function settingsLink() {
		const link = document.createElement("button");
		link.type = "button";
		link.className = "linklike";
		link.textContent = "Settings";
		link.addEventListener("click", openSettings);
		return link;
	}

	/**
	 * Shows the host of the tab, and whether the tools run on it.
	 *
	 * The host rather than the address: the rest of a TRIRIGA URL is a query
	 * string that would fill the panel and say nothing the user does not
	 * already have in front of them.
	 *
	 * @param {object} answer - From `admin.read`, found or not
	 * @returns {void}
	 */
	function showUrl(answer) {
		const address = (answer && answer.host) || "";
		// Whether the tools run here, which is not the same question as
		// whether Chrome let the panel see the tab. A grant of every site
		// hands over the host of every page the browser is on, and `read`
		// still turns down one that is not on the TRIRIGA list, which is also
		// the list the content scripts are registered for. Going by the host
		// put a tick on every page under a broad grant, and on a granted site
		// taken off the list it put one directly above the note saying the
		// tools leave that page alone.
		const works = Boolean(answer && answer.found);

		// The mark is drawn by the stylesheet, which no screen reader reads,
		// so the state is said in words as well.
		urlState.textContent = works
			? "The tools work on this page."
			: "The tools do not work on this page.";

		urlText.textContent = address;
		if (!address) {
			// Naming the host would be the honest thing here and Chrome will
			// not say what it is, so the line spends itself on the one thing
			// that fixes it instead. Built rather than written as markup
			// because the link sits inside the sentence.
			urlText.append(
				"To enable these tools on this page, add the domain to your ",
				settingsLink(),
				".",
			);
		}

		urlLine.className = works ? "url is-ok" : "url is-bad";
		urlLine.hidden = false;
		remeasure();
	}

	/**
	 * Shows the admin-only controls, or the line that stands in for them.
	 *
	 * Everything in the group writes to the server behind the tab rather than
	 * to this browser, so they all need the same rights and one refusal
	 * covers the lot. A remembered refusal takes the group away the same way,
	 * and the live answer behind it puts it back where this account is
	 * entitled to it.
	 *
	 * @param {boolean} allowed - Whether this account is an administrator
	 * @returns {void}
	 */
	function showAdmin(allowed) {
		for (const element of adminOnly) element.hidden = !allowed;
		adminNote.hidden = allowed;
		remeasure();
	}

	/**
	 * Wires up one card.
	 *
	 * The four settings differ in two things: what they write, and whether
	 * the control is a dropdown or a number. Everything else they have in
	 * common — they are read from one request, they all write to the server
	 * behind the tab, they all go when the account turns out not to be an
	 * administrator, and they all report the same way. So this is one
	 * function used four times rather than four copies kept in step by hand.
	 *
	 * @param {object} spec - What this card owns
	 * @param {string} spec.key - `wf`, `imso`, `threads` or `perUser`. It is
	 *   the element id prefix, the part of an answer this card reads, and
	 *   what `admin.write` is told
	 * @param {object[]} [spec.fallback] - The options to offer where the
	 *   environment will not say. A card without one is a number field
	 * @param {string} spec.noun - How the card names itself in its own status
	 *   line, mid-sentence
	 * @returns {object} The card, for `start` to fill in
	 */
	function makeCard({ key, fallback, noun }) {
		const control = document.getElementById(`${key}-control`);
		const warn = document.getElementById(`${key}-warn`);
		const apply = document.getElementById(`${key}-apply`);
		const say = liner(document.getElementById(`${key}-status`));

		// A dropdown has options to offer; a number field has none. That one
		// fact is the whole of the difference between the two kinds of card.
		const isList = Boolean(fallback);

		const cannotRead = isList
			? "The mode in force could not be read. Choosing one still sets it."
			: "The value in force could not be read. Entering one still sets it.";

		// What the environment holds, and what it offers. `current` is null
		// on every TRIRIGA page but the Admin Console, because nothing here
		// can be asked for on its own: only the settings page knows, and only
		// once it has been fetched.
		let current = null;
		let modes = fallback || [];

		// True while the environment is being asked, so a dropdown says as
		// much instead of inviting a choice the panel is about to fill in.
		let reading = false;

		// Whether the user has touched this control themselves. `build`
		// writes to it as well, so the element alone cannot tell a choice
		// from a value the panel put there — and an answer that has just
		// arrived must not mistake its own remembered value for the user's.
		let touched = false;

		/**
		 * What is in the control, as it would be written.
		 *
		 * @returns {string} The value
		 */
		function value() {
			return isList ? control.value : control.value.trim();
		}

		/**
		 * Whether what is in the control could be written at all.
		 *
		 * A dropdown can only hold what it was given. A number is free text
		 * on the Admin Console, so this is where a stray one is caught rather
		 * than posted at the workflow agent.
		 *
		 * There is no ceiling here, because TRIRIGA's own is not knowable
		 * from the outside and a made-up one would turn away values the
		 * server would have taken. Anything the server will not have comes
		 * back as the value it kept instead, which the status line then says.
		 *
		 * @returns {boolean} True where Apply should be live
		 */
		function valid() {
			return isList ? value() !== "" : /^[1-9][0-9]*$/.test(value());
		}

		/**
		 * Matches the Apply button and the warning to what is in the control.
		 *
		 * Apply is away while nothing is chosen, while what is there could
		 * not be written, and while it is what is already in force — so the
		 * button is only there at all when pressing it would change something
		 * on the server. Away rather than greyed out, because four dead
		 * buttons down a narrow panel say the same nothing four times.
		 *
		 * It is set `disabled` as well as hidden, which a hidden button does
		 * not need: `onApply` turns the button off by hand while a save is
		 * in flight, and this is what turns it back on if that save fails.
		 */
		function sync() {
			apply.disabled = !valid() || value() === current;
			apply.hidden = apply.disabled;
			if (warn) {
				const picked = modes.find((one) => one.value === value());
				warn.hidden = !(picked && admin.isDangerous(picked));
			}
			remeasure();
		}

		/**
		 * Fills the control.
		 *
		 * A placeholder goes in front of a dropdown while what is in force is
		 * unknown, so the panel never shows a value as selected that it has
		 * not actually read. A number field is left empty for the same
		 * reason, and left alone once the user is typing in it.
		 */
		function build() {
			if (!isList) {
				if (!touched) control.value = current === null ? "" : current;
				sync();
				return;
			}

			control.textContent = "";

			if (current === null) {
				const placeholder = document.createElement("option");
				placeholder.value = "";
				placeholder.textContent = reading
					? "Reading the current mode…"
					: "Choose a mode…";
				control.appendChild(placeholder);
			}

			for (const one of modes) {
				const element = document.createElement("option");
				element.value = one.value;
				element.textContent = admin.modeLabel(one);
				// The full text TRIRIGA uses, for anyone who hovers.
				element.title = one.full || one.label || one.value;
				control.appendChild(element);
			}

			control.value = current === null ? "" : current;
			sync();
		}

		/**
		 * Whether the environment is in a mode TRIRIGA says never to leave it
		 * in.
		 *
		 * What is in force, not what is in the control: a choice not yet
		 * applied is the user thinking about it, and nothing is wrong with
		 * the server until they press Apply.
		 *
		 * @returns {boolean} True where it is, false where it is not or
		 *   where nothing has been read yet
		 */
		function danger() {
			const held = modes.find((one) => one.value === current);
			return Boolean(held && admin.isDangerous(held));
		}

		/**
		 * Takes what `admin.read` already knew, before any request went out.
		 *
		 * @param {object} answer - From `admin.read`, found
		 * @returns {boolean} Whether what is in force is known already
		 */
		function point(answer) {
			const mine = answer[key];
			if (mine && mine.options && mine.options.length) {
				modes = mine.options.map((option) => ({ ...option, label: option.full }));
			}
			current = mine ? mine.mode : null;
			reading = current === null;
			build();
			return current !== null;
		}

		/**
		 * Takes what the environment said: what it offers and what is in
		 * force, or its refusal.
		 *
		 * Called twice on a page that needs asking — once with what the
		 * environment said last time, so the card is filled as it appears,
		 * and again with the answer to this request.
		 *
		 * @param {object} answered - From `read`'s cache or from `readMode`
		 * @returns {void}
		 */
		function take(answered) {
			// TRIRIGA says so plainly by redirecting the settings page to its
			// unauthorized page, so this is a refusal rather than a guess, and
			// it is a refusal of the admin pages as a whole rather than of one
			// control: the group goes, and the note in its place says what to
			// do about it.
			if (answered.refused) {
				showAdmin(false);
				return;
			}

			const mine = answered[key] || { mode: null, options: null };

			// A choice made while this was in flight belongs to the user, and
			// wins over an answer that has only just arrived. Only a choice
			// the user made counts: where this is the live answer landing on a
			// card already filled from the remembered one, the control holds
			// that remembered value, and putting it back would show it as what
			// is in force — the very thing the request went out to correct.
			const picked = touched ? value() : null;

			if (mine.options && mine.options.length) {
				modes = mine.options.map((option) => ({ ...option, label: option.full }));
			}
			current = mine.mode;
			// A refusal remembered from earlier in the session may have taken
			// the group away, and a refused write may have shut the control;
			// this answer says otherwise.
			showAdmin(true);
			control.disabled = false;
			build();

			if (picked) {
				control.value = picked;
				sync();
			}
		}

		/** Says this card is waiting on the one request the panel makes. */
		function busy() {
			if (current === null) {
				say(isList ? "Reading the current mode…" : "Reading the current value…", "busy");
			}
		}

		/**
		 * Takes the answer to that request, or the lack of one.
		 *
		 * @param {object|null} answered - From `admin.readMode`
		 * @returns {void}
		 */
		function fill(answered) {
			reading = false;

			if (!answered) {
				// Nothing was confirmed, so a remembered value or refusal is
				// all that holds the card, and neither is worth trusting
				// alone: a stale refusal shuts the control on an account
				// entitled to use it, and a stale value shows as what is in
				// force under a line saying it could not be read. An empty
				// answer clears both.
				take({});
				say(cannotRead);
				return;
			}

			take(answered);
			if (!answered.refused) say(current === null ? cannotRead : "");
		}

		/** Writes what is in the control and reports what came back. */
		async function onApply() {
			const target = value();
			const picked = modes.find((one) => one.value === target);

			control.disabled = true;
			apply.disabled = true;
			say("Saving…");

			const wrote = await admin.write(where, key, target);

			if (wrote.ok) {
				control.disabled = false;
				// The user's value is now the server's, so the card is the
				// panel's to fill again.
				touched = false;
				// The environment echoed the value it accepted, so this is
				// its word rather than ours, and what is in force is known
				// from here on even on a page that could not read it to begin
				// with.
				current = wrote.echoed;
				build();
				paint();
				say(
					`Saved. ${noun} is now ${picked ? admin.modeLabel(picked) : wrote.echoed}.`,
					"ok",
				);
				return;
			}

			// The environment refusing the write outright is it saying this
			// account is not an administrator, which is the same answer the
			// read gets from the unauthorized page: the group goes, and the
			// note says why. Handing the control back would only invite the
			// user to find out again.
			if (wrote.reason === "forbidden") {
				showAdmin(false);
				return;
			}

			say(failure(wrote, modes), "bad");

			control.disabled = false;
			sync();
		}

		// A dropdown is done when it changes; a number field has to be
		// followed as it is typed in, or Apply sits dead until it loses
		// focus.
		control.addEventListener(isList ? "change" : "input", () => {
			touched = true;
			sync();
		});

		apply.addEventListener("click", () => {
			onApply().catch((err) => {
				console.error(`Trifecta Developer Tools: could not set ${key}`, err);
				control.disabled = false;
				sync();
				say("Something went wrong. The console has the details.", "bad");
			});
		});

		return { point, take, busy, fill, danger };
	}

	// The four, in the order the panel shows them. `fallback` is what a card
	// offers where the environment will not say, and a card without one is a
	// number field.
	const cards = [
		{ key: "wf", fallback: admin.MODES, noun: "Workflow logging" },
		{ key: "imso", fallback: admin.IMSO_MODES, noun: "Smart object mode" },
		{ key: "threads", noun: "Workflow max threads" },
		{ key: "perUser", noun: "Max active threads per user" },
	].map(makeCard);

	/**
	 * Turns the toolbar mark red while this environment is in a mode TRIRIGA
	 * says never to leave it in, and back to the usual one while it is not.
	 *
	 * Against the tab rather than the whole browser, because the mode belongs
	 * to the environment behind the tab: a tab on production is not in
	 * trouble because dev is.
	 *
	 * Chrome only hears about it while this panel is open, so the mark says
	 * what was true the last time somebody looked. Catching an environment
	 * that went bad on its own would mean reading every TRIRIGA tab on a
	 * timer, which is a great deal of fetching for a setting that only this
	 * panel and the Admin Console can change.
	 *
	 * The verdict is also left where the worker can find it, because Chrome
	 * clears a tab's own mark every time the tab navigates: without that, a
	 * reload would take the red mark off an environment that is still in the
	 * mode, and nothing would put it back until somebody opened this panel.
	 *
	 * @returns {void}
	 */
	function paint() {
		if (!where) return;

		const danger = cards.some((card) => card.danger());
		// A read that never answered leaves the mark where it was. Taking a
		// red mark off an environment on the strength of a timeout is the
		// one mistake here that matters, and an Apply on another card is
		// enough to reach this with every card cleared.
		if (!danger && unconfirmed) return;

		chrome.action.setIcon({ tabId: where.tabId, path: settings.mark(danger) }).catch(
			(err) => {
				// The tab has closed under us, most likely. The mark only
				// repeats what the card above it already says in words, so
				// there is nothing here worth interrupting anyone over.
				console.debug("Trifecta Developer Tools: could not set the mark", err);
			},
		);

		// For the worker, which repaints the mark the next time this tab
		// loads a page. It answers for itself if the store is unreadable.
		settings.writeDanger(where.origin, danger);
	}

	/**
	 * Shows the note for a tab the panel can read that is not on the list.
	 *
	 * A tab it cannot read at all gets nothing here. The line at the top has
	 * already named that case and carries the way out of it, and saying the
	 * same thing again underneath, larger and in a box, made the emptiest
	 * state the busiest one on the panel.
	 *
	 * @param {object} answer - From `admin.read`, with `found` false
	 * @returns {void}
	 */
	function showNote(answer) {
		const host = answer && answer.host;
		if (!host) return;

		noteTitle.textContent = `${host} is not on your TRIRIGA list`;
		noteBody.textContent =
			"Add it below if it is a TRIRIGA environment. Until then the tools " +
			"leave this page alone.";

		note.hidden = false;
		remeasure();
	}

	/** Looks at the active tab and shows the cards if it is TRIRIGA. */
	async function start() {
		const answer = await admin.read();

		// Said for every tab, TRIRIGA or not: it is the one line on the panel
		// that is about the page in front of the user rather than about what
		// this extension can do there.
		showUrl(answer);

		if (!answer.found) {
			showNote(answer);
			return;
		}

		where = answer;
		origin = answer.origin;

		// The Admin Console page carries all four settings in its own
		// controls, so `read` has them already — but as a starting point
		// rather than an answer. That page saves workflow logging with an
		// XHR and never reloads, so the option the server marked can be a
		// save behind what is in force.
		let seen = false;
		for (const card of cards) seen = card.point(answer) || seen;

		// Nothing has said this account is not an administrator, so the group
		// goes up. A refusal below takes it away again.
		showAdmin(true);

		// Where the tab had nothing to show, what this environment said last
		// time the panel was open, so the cards are filled as they appear
		// rather than a second later. The request below still goes out and
		// corrects them.
		if (!seen && answer.cached) {
			for (const card of cards) card.take(answer.cached);
		}

		// Everything known so far, on the toolbar.
		paint();

		// The switch is read second. The cards are what the panel is for, and
		// they should not sit hidden behind another await to find out whether
		// a session is being held open.
		showStay(await keep.read(origin));
		stay.hidden = false;
		remeasure();

		// Everything above came from what was already known, so the panel is
		// drawn by now. The environment itself has the last word, whatever
		// the tab or the cache said, and `read` has usually started this
		// request already — so asking always costs a wait on an answer
		// that is on its way rather than a request of its own.
		for (const card of cards) card.busy();
		const answered = await admin.readMode(where);
		unconfirmed = !answered;
		for (const card of cards) card.fill(answered);
		// Only where the environment actually answered. A read that times
		// out clears what the cards hold, and repainting on that would take
		// the red mark off an environment nothing has shown to be safe.
		if (answered) paint();
	}

	try {
		document.getElementById("version").textContent =
			`v${chrome.runtime.getManifest().version}`;
	} catch (err) {
		document.getElementById("version").textContent = "";
	}

	document.getElementById("open-settings").addEventListener("click", openSettings);

	stayOn.addEventListener("change", () => {
		if (!origin) return;
		// Writing the switch is the whole of it: the worker watches that
		// storage area, so it hears about this whether or not it happens to be
		// running, and what it then finds comes back through `onChanged`
		// below rather than through a reply.
		sayStay(stayOn.checked ? "Checking…" : "");
		keep.set(origin, stayOn.checked).catch((err) => {
			console.error("Trifecta Developer Tools: could not change the switch", err);
			sayStay("The switch could not be changed.", "bad");
		});
	});

	// The first check lands a moment after the switch is flipped, and later
	// ones while the panel sits open, so the line follows the storage rather
	// than being written once and left.
	try {
		chrome.storage.session.onChanged.addListener((changes) => {
			if (!origin) return;
			const change = changes[keep.key(origin)];
			if (change) showStay(change.newValue);
		});
	} catch (err) {
		// No session storage area to watch. The switch still works; its line
		// just will not catch up until the panel is opened again.
	}

	start().catch((err) => {
		console.error("Trifecta Developer Tools: could not read the environment", err);
		// Said plainly, because `showNote({})` used to draw the same note
		// here as a tab that is simply not TRIRIGA: a fault in the panel and
		// a page it cannot see looked identical from the outside, and "it
		// does not display" could mean either.
		noteTitle.textContent = "The panel itself failed";
		noteBody.textContent = String((err && err.message) || err);
		note.classList.add("is-warn");
		note.hidden = false;
		remeasure();
	});
})();
